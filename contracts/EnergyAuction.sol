// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "./EnergyToken.sol";

interface IEnergyCertificateAuction {
    function mintCertificate(address consumer, address producer, uint256 amount) external returns (uint256);
}

/**
 * @title EnergyAuction
 * @dev English auction system for energy tokens using Pull-over-Push refunds
 * to prevent DoS attacks by malicious bidder contracts.
 */
contract EnergyAuction is Ownable, ReentrancyGuard {
    using SafeERC20 for EnergyToken;

    IEnergyCertificateAuction public energyCertificate;
    EnergyToken public immutable energyToken;

    uint256 public auctionCount;

    struct Auction {
        uint256 id;
        address seller;
        uint256 tokenAmount;      // kWh being auctioned
        uint256 startingPrice;    // minimum bid in wei
        uint256 endTime;          // timestamp when auction ends
        address highestBidder;
        uint256 highestBid;
        bool ended;               // true after finalization
        bool cancelled;           // true if cancelled
    }

    mapping(uint256 => Auction) public auctions;
    // Pull-payment balances for outbid bidders
    mapping(address => uint256) public pendingReturns;

    event AuctionCreated(uint256 indexed auctionId, address indexed seller, uint256 amount, uint256 startingPrice, uint256 endTime);
    event BidPlaced(uint256 indexed auctionId, address indexed bidder, uint256 amount);
    event AuctionEnded(uint256 indexed auctionId, address indexed winner, uint256 tokenAmount, uint256 finalPrice);
    event AuctionCancelled(uint256 indexed auctionId, address indexed seller);
    event PendingReturnAdded(address indexed bidder, uint256 amount);
    event PendingReturnWithdrawn(address indexed bidder, uint256 amount);
    event CertificateContractUpdated(address indexed certContract);

    constructor(address _energyTokenAddress) Ownable(msg.sender) {
        require(_energyTokenAddress != address(0), "Invalid token address");
        energyToken = EnergyToken(_energyTokenAddress);
    }

    function setCertificateContract(address _cert) external onlyOwner {
        require(_cert != address(0), "Invalid certificate address");
        energyCertificate = IEnergyCertificateAuction(_cert);
        emit CertificateContractUpdated(_cert);
    }

    /**
     * @dev Seller creates a timed auction for their energy tokens
     */
    function createAuction(uint256 amount, uint256 startingPrice, uint256 durationMinutes) external nonReentrant {
        require(amount > 0, "Amount must be greater than 0");
        require(startingPrice > 0, "Starting price must be greater than 0");
        require(durationMinutes > 0, "Duration must be greater than 0");
        require(durationMinutes <= 1440, "Duration cannot exceed 24 hours");

        uint256 tokenAmount = amount * 10 ** energyToken.decimals();
        require(energyToken.balanceOf(msg.sender) >= tokenAmount, "Insufficient token balance");

        energyToken.safeTransferFrom(msg.sender, address(this), tokenAmount);

        auctionCount++;
        uint256 endTime = block.timestamp + (durationMinutes * 1 minutes);

        auctions[auctionCount] = Auction({
            id: auctionCount,
            seller: msg.sender,
            tokenAmount: amount,
            startingPrice: startingPrice,
            endTime: endTime,
            highestBidder: address(0),
            highestBid: 0,
            ended: false,
            cancelled: false
        });

        emit AuctionCreated(auctionCount, msg.sender, amount, startingPrice, endTime);
    }

    /**
     * @dev Place a bid on an active auction. Outbid funds are credited to pendingReturns (Pull pattern).
     */
    function placeBid(uint256 auctionId) external payable nonReentrant {
        Auction storage auction = auctions[auctionId];

        require(auction.id != 0, "Auction does not exist");
        require(!auction.ended, "Auction has ended");
        require(!auction.cancelled, "Auction was cancelled");
        require(block.timestamp < auction.endTime, "Auction time expired");
        require(msg.sender != auction.seller, "Seller cannot bid");
        require(msg.value >= auction.startingPrice, "Bid below starting price");
        require(msg.value > auction.highestBid, "Bid must be higher than current highest");

        address previousBidder = auction.highestBidder;
        uint256 previousBid = auction.highestBid;

        auction.highestBidder = msg.sender;
        auction.highestBid = msg.value;

        if (previousBidder != address(0)) {
            pendingReturns[previousBidder] += previousBid;
            emit PendingReturnAdded(previousBidder, previousBid);
        }

        emit BidPlaced(auctionId, msg.sender, msg.value);
    }

    /**
     * @dev Outbid participants withdraw their refundable ETH safely
     */
    function withdrawPendingReturn() external nonReentrant {
        uint256 amount = pendingReturns[msg.sender];
        require(amount > 0, "No pending returns");

        pendingReturns[msg.sender] = 0;

        (bool sent, ) = payable(msg.sender).call{value: amount}("");
        require(sent, "ETH withdrawal failed");

        emit PendingReturnWithdrawn(msg.sender, amount);
    }

    /**
     * @dev End an auction after time has expired
     */
    function endAuction(uint256 auctionId) external nonReentrant {
        Auction storage auction = auctions[auctionId];

        require(auction.id != 0, "Auction does not exist");
        require(!auction.ended, "Auction already ended");
        require(!auction.cancelled, "Auction was cancelled");
        require(block.timestamp >= auction.endTime, "Auction not yet expired");

        auction.ended = true;

        uint256 tokenAmount = auction.tokenAmount * 10 ** energyToken.decimals();

        if (auction.highestBidder != address(0)) {
            energyToken.safeTransfer(auction.highestBidder, tokenAmount);

            (bool sellerSent, ) = payable(auction.seller).call{value: auction.highestBid}("");
            require(sellerSent, "Seller ETH transfer failed");

            if (address(energyCertificate) != address(0)) {
                energyCertificate.mintCertificate(auction.highestBidder, auction.seller, auction.tokenAmount);
            }

            emit AuctionEnded(auctionId, auction.highestBidder, auction.tokenAmount, auction.highestBid);
        } else {
            energyToken.safeTransfer(auction.seller, tokenAmount);

            emit AuctionEnded(auctionId, address(0), auction.tokenAmount, 0);
        }
    }

    /**
     * @dev Seller cancels auction (only if no bids have been placed)
     */
    function cancelAuction(uint256 auctionId) external nonReentrant {
        Auction storage auction = auctions[auctionId];

        require(auction.id != 0, "Auction does not exist");
        require(auction.seller == msg.sender, "Only seller can cancel");
        require(!auction.ended, "Auction already ended");
        require(!auction.cancelled, "Auction already cancelled");
        require(auction.highestBidder == address(0), "Cannot cancel with active bids");

        auction.cancelled = true;

        uint256 tokenAmount = auction.tokenAmount * 10 ** energyToken.decimals();
        energyToken.safeTransfer(msg.sender, tokenAmount);

        emit AuctionCancelled(auctionId, msg.sender);
    }

    /**
     * @dev Get all active auctions (not ended and not cancelled)
     */
    function getActiveAuctions() external view returns (Auction[] memory) {
        uint256 activeCount = 0;
        for (uint256 i = 1; i <= auctionCount; i++) {
            if (!auctions[i].ended && !auctions[i].cancelled) activeCount++;
        }

        Auction[] memory active = new Auction[](activeCount);
        uint256 index = 0;
        for (uint256 i = 1; i <= auctionCount; i++) {
            if (!auctions[i].ended && !auctions[i].cancelled) {
                active[index] = auctions[i];
                index++;
            }
        }
        return active;
    }

    /**
     * @dev Get details of a single auction
     */
    function getAuction(uint256 auctionId) external view returns (Auction memory) {
        return auctions[auctionId];
    }
}
