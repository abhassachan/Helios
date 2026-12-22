import { expect } from "chai";
import { network } from "hardhat";

const { ethers } = await network.connect();

describe("EnergyAuction", function () {
  async function deployFixture() {
    const [owner, seller, bidder1, bidder2] = await ethers.getSigners();
    const token = await ethers.deployContract("EnergyToken");
    const auction = await ethers.deployContract("EnergyAuction", [await token.getAddress()]);
    const cert = await ethers.deployContract("EnergyCertificate");

    await auction.setCertificateContract(await cert.getAddress());
    await cert.setAuthorizedMinter(await auction.getAddress(), true);

    await token.connect(seller).generateEnergy(250);
    await token
      .connect(seller)
      .approve(await auction.getAddress(), ethers.parseUnits("250", 18));

    return { token, auction, cert, owner, seller, bidder1, bidder2 };
  }

  it("credits pendingReturns on outbid and allows safe pull withdrawal", async function () {
    const { auction, seller, bidder1, bidder2 } = await deployFixture();

    await auction.connect(seller).createAuction(100, ethers.parseEther("0.1"), 60);

    await expect(
      auction.connect(bidder1).placeBid(1, { value: ethers.parseEther("0.2") })
    )
      .to.emit(auction, "BidPlaced")
      .withArgs(1n, bidder1.address, ethers.parseEther("0.2"));

    // Bidder2 outbids Bidder1 -> Bidder1's 0.2 ETH goes into pendingReturns
    await expect(
      auction.connect(bidder2).placeBid(1, { value: ethers.parseEther("0.3") })
    )
      .to.emit(auction, "PendingReturnAdded")
      .withArgs(bidder1.address, ethers.parseEther("0.2"));

    expect(await auction.pendingReturns(bidder1.address)).to.equal(ethers.parseEther("0.2"));

    const balBefore = await ethers.provider.getBalance(bidder1.address);
    const withdrawTx = await auction.connect(bidder1).withdrawPendingReturn();
    const receipt = await withdrawTx.wait();
    const gasCost = receipt!.gasUsed * receipt!.gasPrice;
    const balAfter = await ethers.provider.getBalance(bidder1.address);

    expect(balAfter - balBefore + gasCost).to.equal(ethers.parseEther("0.2"));
    expect(await auction.pendingReturns(bidder1.address)).to.equal(0n);

    await expect(auction.connect(bidder1).withdrawPendingReturn()).to.be.revertedWith(
      "No pending returns"
    );
  });

  it("finalizes auction after expiry, transfers tokens/ETH, and mints REC NFT", async function () {
    const { token, auction, cert, seller, bidder1 } = await deployFixture();

    await auction.connect(seller).createAuction(250, ethers.parseEther("0.5"), 10);
    await auction.connect(bidder1).placeBid(1, { value: ethers.parseEther("0.8") });

    // Cannot end before expiry
    await expect(auction.endAuction(1)).to.be.revertedWith("Auction not yet expired");

    // Advance EVM time by 11 minutes
    await ethers.provider.send("evm_increaseTime", [11 * 60]);
    await ethers.provider.send("evm_mine", []);

    const sellerBefore = await ethers.provider.getBalance(seller.address);
    await expect(auction.endAuction(1))
      .to.emit(auction, "AuctionEnded")
      .withArgs(1n, bidder1.address, 250n, ethers.parseEther("0.8"));
    const sellerAfter = await ethers.provider.getBalance(seller.address);

    expect(sellerAfter - sellerBefore).to.equal(ethers.parseEther("0.8"));
    expect(await token.getEnergyBalance(bidder1.address)).to.equal(250n);
    expect(await cert.ownerOf(1)).to.equal(bidder1.address);
  });

  it("returns tokens to seller when auction ends with no bids or is cancelled", async function () {
    const { token, auction, seller, bidder1 } = await deployFixture();

    await auction.connect(seller).createAuction(50, ethers.parseEther("0.1"), 5);
    await expect(auction.connect(seller).cancelAuction(1))
      .to.emit(auction, "AuctionCancelled")
      .withArgs(1n, seller.address);
    expect(await token.getEnergyBalance(seller.address)).to.equal(250n);

    // Create a second auction and let it expire with 0 bids
    await auction.connect(seller).createAuction(50, ethers.parseEther("0.1"), 5);
    await ethers.provider.send("evm_increaseTime", [6 * 60]);
    await ethers.provider.send("evm_mine", []);

    await expect(auction.connect(bidder1).endAuction(2))
      .to.emit(auction, "AuctionEnded")
      .withArgs(2n, ethers.ZeroAddress, 50n, 0n);
    expect(await token.getEnergyBalance(seller.address)).to.equal(250n);
  });
});
