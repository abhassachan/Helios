// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Test.sol";
import "../contracts/EnergyToken.sol";
import "../contracts/Marketplace.sol";
import "../contracts/EnergyAuction.sol";
import "../contracts/EnergyCertificate.sol";

contract SolarFuzzTest is Test {
    EnergyToken public token;
    Marketplace public marketplace;
    EnergyAuction public auction;
    EnergyCertificate public cert;

    address public seller = makeAddr("seller");
    address public buyer = makeAddr("buyer");
    address public treasury = makeAddr("treasury");

    function setUp() public {
        token = new EnergyToken();
        marketplace = new Marketplace(address(token));
        auction = new EnergyAuction(address(token));
        cert = new EnergyCertificate();

        marketplace.setCertificateContract(address(cert));
        auction.setCertificateContract(address(cert));
        cert.setAuthorizedMinter(address(marketplace), true);
        cert.setAuthorizedMinter(address(auction), true);
    }

    function testFuzz_EnergyMintingAndBalance(uint256 amount) public {
        amount = bound(amount, 1, 1_000_000);

        vm.prank(seller);
        token.generateEnergy(amount);

        assertEq(token.getEnergyBalance(seller), amount);
        assertEq(token.balanceOf(seller), amount * 10 ** token.decimals());
    }

    function testFuzz_MarketplaceFeeAndPurchase(
        uint256 listAmount,
        uint256 buyAmount,
        uint256 pricePerUnit,
        uint256 feeBps
    ) public {
        listAmount = bound(listAmount, 1, 10_000);
        buyAmount = bound(buyAmount, 1, listAmount);
        pricePerUnit = bound(pricePerUnit, 1, 1 ether);
        feeBps = bound(feeBps, 0, 500);

        marketplace.setProtocolFee(feeBps, treasury);

        vm.startPrank(seller);
        token.generateEnergy(listAmount);
        token.approve(address(marketplace), listAmount * 10 ** token.decimals());
        marketplace.listEnergy(listAmount, pricePerUnit);
        vm.stopPrank();

        uint256 totalPrice = buyAmount * pricePerUnit;
        uint256 overpay = 0.05 ether;
        vm.deal(buyer, totalPrice + overpay);

        uint256 sellerBefore = seller.balance;
        uint256 treasuryBefore = treasury.balance;
        uint256 buyerBefore = buyer.balance;

        vm.prank(buyer);
        marketplace.buyEnergy{value: totalPrice + overpay}(1, buyAmount);

        uint256 expectedFee = (totalPrice * feeBps) / 10_000;
        uint256 expectedSellerProceeds = totalPrice - expectedFee;

        assertEq(treasury.balance - treasuryBefore, expectedFee);
        assertEq(seller.balance - sellerBefore, expectedSellerProceeds);
        assertEq(buyerBefore - buyer.balance, totalPrice);
        assertEq(token.getEnergyBalance(buyer), buyAmount);
        assertEq(cert.ownerOf(1), buyer);
    }

    function testFuzz_AuctionOutbidPullPayment(uint256 bid1, uint256 bid2) public {
        bid1 = bound(bid1, 0.01 ether, 10 ether);
        bid2 = bound(bid2, bid1 + 1, 20 ether);

        address bidder1 = makeAddr("bidder1");
        address bidder2 = makeAddr("bidder2");

        vm.startPrank(seller);
        token.generateEnergy(100);
        token.approve(address(auction), 100 * 10 ** token.decimals());
        auction.createAuction(100, 0.01 ether, 60);
        vm.stopPrank();

        vm.deal(bidder1, bid1);
        vm.prank(bidder1);
        auction.placeBid{value: bid1}(1);

        vm.deal(bidder2, bid2);
        vm.prank(bidder2);
        auction.placeBid{value: bid2}(1);

        assertEq(auction.pendingReturns(bidder1), bid1);

        uint256 beforeWithdraw = bidder1.balance;
        vm.prank(bidder1);
        auction.withdrawPendingReturn();

        assertEq(bidder1.balance - beforeWithdraw, bid1);
        assertEq(auction.pendingReturns(bidder1), 0);
    }

    function testFuzz_CertificateOnChainURI(uint256 amount) public {
        amount = bound(amount, 1, 5_000);

        cert.setAuthorizedMinter(address(this), true);
        uint256 tokenId = cert.mintCertificate(buyer, seller, amount);

        string memory uri = cert.tokenURI(tokenId);
        assertTrue(bytes(uri).length > 30);
    }
}
