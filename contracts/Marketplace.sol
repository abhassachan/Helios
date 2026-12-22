// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "./EnergyToken.sol";

interface IEnergyCertificate {
    function mintCertificate(address consumer, address producer, uint256 amount) external returns (uint256);
}

/**
 * @title Marketplace
 * @dev Handles peer-to-peer fixed-price energy trading with ReentrancyGuard,
 * SafeERC20, low-level ETH calls, and configurable protocol fees.
 */
contract Marketplace is Ownable, ReentrancyGuard {
    using SafeERC20 for EnergyToken;

    uint256 public constant MAX_FEE_BPS = 500; // 5% cap
    uint256 public constant BPS_DENOMINATOR = 10_000;

    IEnergyCertificate public energyCertificate;
    EnergyToken public immutable energyToken;

    uint256 public feeBps;
    address public feeRecipient;
    uint256 public listingCount;

    struct Listing {
        uint256 id;
        address seller;
        uint256 amount;       // in kWh tokens
        uint256 pricePerUnit; // price in wei per kWh
        bool isActive;        // false once sold or cancelled
    }

    mapping(uint256 => Listing) public listings;

    event EnergyListed(uint256 indexed listingId, address indexed seller, uint256 amount, uint256 pricePerUnit);
    event EnergyPurchased(uint256 indexed listingId, address indexed buyer, address indexed seller, uint256 amount, uint256 totalPrice);
    event ListingCancelled(uint256 indexed listingId, address indexed seller);
    event CertificateContractUpdated(address indexed certContract);
    event ProtocolFeeUpdated(uint256 feeBps, address indexed feeRecipient);

    constructor(address _energyTokenAddress) Ownable(msg.sender) {
        require(_energyTokenAddress != address(0), "Invalid token address");
        energyToken = EnergyToken(_energyTokenAddress);
        feeRecipient = msg.sender;
    }

    function setCertificateContract(address _cert) external onlyOwner {
        require(_cert != address(0), "Invalid certificate address");
        energyCertificate = IEnergyCertificate(_cert);
        emit CertificateContractUpdated(_cert);
    }

    function setProtocolFee(uint256 _feeBps, address _feeRecipient) external onlyOwner {
        require(_feeBps <= MAX_FEE_BPS, "Fee exceeds 5% cap");
        require(_feeRecipient != address(0), "Invalid fee recipient");
        feeBps = _feeBps;
        feeRecipient = _feeRecipient;
        emit ProtocolFeeUpdated(_feeBps, _feeRecipient);
    }

    /**
     * @dev Producer lists their energy tokens for sale
     */
    function listEnergy(uint256 amount, uint256 pricePerUnit) external nonReentrant {
        require(amount > 0, "Amount must be greater than 0");
        require(pricePerUnit > 0, "Price must be greater than 0");

        uint256 tokenAmount = amount * 10 ** energyToken.decimals();
        require(energyToken.balanceOf(msg.sender) >= tokenAmount, "Insufficient token balance");

        energyToken.safeTransferFrom(msg.sender, address(this), tokenAmount);

        listingCount++;
        listings[listingCount] = Listing({
            id: listingCount,
            seller: msg.sender,
            amount: amount,
            pricePerUnit: pricePerUnit,
            isActive: true
        });

        emit EnergyListed(listingCount, msg.sender, amount, pricePerUnit);
    }

    /**
     * @dev Consumer buys energy from a listing (supports partial purchases)
     */
    function buyEnergy(uint256 listingId, uint256 amountToBuy) external payable nonReentrant {
        Listing storage listing = listings[listingId];

        require(listing.isActive, "Listing is not active");
        require(listing.seller != msg.sender, "Cannot buy your own listing");
        require(amountToBuy > 0, "Amount must be greater than 0");
        require(amountToBuy <= listing.amount, "Amount exceeds listing");

        uint256 totalPrice = amountToBuy * listing.pricePerUnit;
        require(msg.value >= totalPrice, "Insufficient ETH sent");

        // Checks-Effects-Interactions: update state before external calls
        listing.amount -= amountToBuy;
        if (listing.amount == 0) {
            listing.isActive = false;
        }

        uint256 fee = (totalPrice * feeBps) / BPS_DENOMINATOR;
        uint256 sellerProceeds = totalPrice - fee;

        uint256 tokenAmount = amountToBuy * 10 ** energyToken.decimals();
        energyToken.safeTransfer(msg.sender, tokenAmount);

        if (fee > 0) {
            (bool feeSent, ) = payable(feeRecipient).call{value: fee}("");
            require(feeSent, "Fee transfer failed");
        }

        (bool sellerSent, ) = payable(listing.seller).call{value: sellerProceeds}("");
        require(sellerSent, "Seller ETH transfer failed");

        if (msg.value > totalPrice) {
            (bool refundSent, ) = payable(msg.sender).call{value: msg.value - totalPrice}("");
            require(refundSent, "Refund transfer failed");
        }

        if (address(energyCertificate) != address(0)) {
            energyCertificate.mintCertificate(msg.sender, listing.seller, amountToBuy);
        }

        emit EnergyPurchased(listingId, msg.sender, listing.seller, amountToBuy, totalPrice);
    }

    /**
     * @dev Seller can cancel their listing and get tokens back
     */
    function cancelListing(uint256 listingId) external nonReentrant {
        Listing storage listing = listings[listingId];

        require(listing.isActive, "Listing is not active");
        require(listing.seller == msg.sender, "Only seller can cancel");

        listing.isActive = false;

        uint256 tokenAmount = listing.amount * 10 ** energyToken.decimals();
        energyToken.safeTransfer(msg.sender, tokenAmount);

        emit ListingCancelled(listingId, msg.sender);
    }

    /**
     * @dev Get all active listings
     */
    function getActiveListings() external view returns (Listing[] memory) {
        uint256 activeCount = 0;
        for (uint256 i = 1; i <= listingCount; i++) {
            if (listings[i].isActive) activeCount++;
        }

        Listing[] memory active = new Listing[](activeCount);
        uint256 index = 0;
        for (uint256 i = 1; i <= listingCount; i++) {
            if (listings[i].isActive) {
                active[index] = listings[i];
                index++;
            }
        }
        return active;
    }
}
