import { expect } from "chai";
import { network } from "hardhat";

const { ethers } = await network.connect();

describe("Marketplace", function () {
  async function deployFixture() {
    const [owner, seller, buyer, treasury] = await ethers.getSigners();
    const token = await ethers.deployContract("EnergyToken");
    const marketplace = await ethers.deployContract("Marketplace", [await token.getAddress()]);
    const cert = await ethers.deployContract("EnergyCertificate");

    await marketplace.setCertificateContract(await cert.getAddress());
    await cert.setAuthorizedMinter(await marketplace.getAddress(), true);

    await token.connect(seller).generateEnergy(100);
    await token
      .connect(seller)
      .approve(await marketplace.getAddress(), ethers.parseUnits("100", 18));

    return { token, marketplace, cert, owner, seller, buyer, treasury };
  }

  it("lists energy, supports partial purchases, refunds excess ETH, and mints REC NFT", async function () {
    const { token, marketplace, cert, seller, buyer } = await deployFixture();
    const pricePerUnit = ethers.parseEther("0.01");

    await expect(marketplace.connect(seller).listEnergy(100, pricePerUnit))
      .to.emit(marketplace, "EnergyListed")
      .withArgs(1n, seller.address, 100n, pricePerUnit);

    const sellerBefore = await ethers.provider.getBalance(seller.address);

    // Partial purchase of 60 kWh with 1 ETH sent (0.6 ETH needed -> 0.4 ETH refunded)
    const tx = await marketplace.connect(buyer).buyEnergy(1, 60, {
      value: ethers.parseEther("1.0"),
    });
    await expect(tx)
      .to.emit(marketplace, "EnergyPurchased")
      .withArgs(1n, buyer.address, seller.address, 60n, ethers.parseEther("0.6"));

    const sellerAfter = await ethers.provider.getBalance(seller.address);
    expect(sellerAfter - sellerBefore).to.equal(ethers.parseEther("0.6"));
    expect(await token.getEnergyBalance(buyer.address)).to.equal(60n);

    // Listing should still be active with 40 kWh left
    const active = await marketplace.getActiveListings();
    expect(active.length).to.equal(1);
    expect(active[0].amount).to.equal(40n);

    // Buyer received Silver tier REC NFT #1 (60 kWh)
    expect(await cert.ownerOf(1)).to.equal(buyer.address);
  });

  it("distributes protocol fees accurately and caps fees at 5%", async function () {
    const { marketplace, owner, seller, buyer, treasury } = await deployFixture();

    await expect(marketplace.connect(owner).setProtocolFee(600, treasury.address)).to.be.revertedWith(
      "Fee exceeds 5% cap"
    );

    // 2% fee (200 bps)
    await marketplace.connect(owner).setProtocolFee(200, treasury.address);
    const pricePerUnit = ethers.parseEther("0.1");
    await marketplace.connect(seller).listEnergy(10, pricePerUnit);

    const treasuryBefore = await ethers.provider.getBalance(treasury.address);
    const sellerBefore = await ethers.provider.getBalance(seller.address);

    await marketplace.connect(buyer).buyEnergy(1, 10, { value: ethers.parseEther("1.0") });

    const treasuryAfter = await ethers.provider.getBalance(treasury.address);
    const sellerAfter = await ethers.provider.getBalance(seller.address);

    expect(treasuryAfter - treasuryBefore).to.equal(ethers.parseEther("0.02"));
    expect(sellerAfter - sellerBefore).to.equal(ethers.parseEther("0.98"));
  });

  it("prevents self-purchase and allows seller to cancel listing", async function () {
    const { token, marketplace, seller } = await deployFixture();
    await marketplace.connect(seller).listEnergy(50, ethers.parseEther("0.01"));

    await expect(
      marketplace.connect(seller).buyEnergy(1, 10, { value: ethers.parseEther("0.1") })
    ).to.be.revertedWith("Cannot buy your own listing");

    await expect(marketplace.connect(seller).cancelListing(1))
      .to.emit(marketplace, "ListingCancelled")
      .withArgs(1n, seller.address);

    expect(await token.getEnergyBalance(seller.address)).to.equal(100n);
    expect((await marketplace.getActiveListings()).length).to.equal(0);
  });
});
