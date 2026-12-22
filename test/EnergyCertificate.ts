import { expect } from "chai";
import { network } from "hardhat";

const { ethers } = await network.connect();

describe("EnergyCertificate", function () {
  async function deployFixture() {
    const [owner, minter, consumer, producer, unauthorized] = await ethers.getSigners();
    const cert = await ethers.deployContract("EnergyCertificate");
    await cert.setAuthorizedMinter(minter.address, true);
    return { cert, owner, minter, consumer, producer, unauthorized };
  }

  it("restricts minting to authorized minters only", async function () {
    const { cert, consumer, producer, unauthorized } = await deployFixture();
    await expect(
      cert.connect(unauthorized).mintCertificate(consumer.address, producer.address, 50)
    ).to.be.revertedWith("Not authorized to mint certificates");
  });

  it("generates on-chain base64 JSON and SVG metadata with correct tiers", async function () {
    const { cert, minter, consumer, producer } = await deployFixture();

    const tiers: Array<[number, string]> = [
      [25, "Bronze"],
      [150, "Silver"],
      [350, "Gold"],
      [600, "Diamond"],
    ];

    for (let i = 0; i < tiers.length; i++) {
      const [amount, expectedTier] = tiers[i];
      await cert.connect(minter).mintCertificate(consumer.address, producer.address, amount);

      const uri = await cert.tokenURI(i + 1);
      expect(uri.startsWith("data:application/json;base64,")).to.equal(true);

      const jsonBase64 = uri.replace("data:application/json;base64,", "");
      const metadata = JSON.parse(Buffer.from(jsonBase64, "base64").toString("utf8"));

      expect(metadata.name).to.equal(`Green Energy Certificate #${i + 1}`);
      expect(metadata.image.startsWith("data:image/svg+xml;base64,")).to.equal(true);

      const tierAttr = metadata.attributes.find((a: any) => a.trait_type === "Tier");
      expect(tierAttr.value).to.equal(expectedTier);
    }
  });
});
