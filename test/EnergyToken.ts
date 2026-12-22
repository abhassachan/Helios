import { expect } from "chai";
import { network } from "hardhat";

const { ethers } = await network.connect();

describe("EnergyToken", function () {
  async function deployFixture() {
    const [owner, oracle, producer, attacker] = await ethers.getSigners();
    const token = await ethers.deployContract("EnergyToken");
    return { token, owner, oracle, producer, attacker };
  }

  it("mints energy tokens in demo mode and tracks kWh balances", async function () {
    const { token, producer } = await deployFixture();

    await expect(token.connect(producer).generateEnergy(25))
      .to.emit(token, "EnergyGenerated")
      .withArgs(producer.address, 25n);

    expect(await token.getEnergyBalance(producer.address)).to.equal(25n);
    expect(await token.energyGenerated(producer.address)).to.equal(25n);
    expect(await token.balanceOf(producer.address)).to.equal(ethers.parseUnits("25", 18));
  });

  it("reverts when minting 0 energy", async function () {
    const { token, producer } = await deployFixture();
    await expect(token.connect(producer).generateEnergy(0)).to.be.revertedWith(
      "Amount must be greater than 0"
    );
  });

  it("enforces EIP-712 smart-meter oracle signature when verification is enabled", async function () {
    const { token, owner, oracle, producer, attacker } = await deployFixture();

    await token.connect(owner).setSmartMeterOracle(oracle.address);
    await token.connect(owner).setOracleVerification(true);

    // Direct minting is blocked when oracle proof is required
    await expect(token.connect(producer).generateEnergy(10)).to.be.revertedWith(
      "Oracle signature required"
    );

    const chainId = (await ethers.provider.getNetwork()).chainId;
    const domain = {
      name: "SolarEnergyToken",
      version: "1",
      chainId,
      verifyingContract: await token.getAddress(),
    };
    const types = {
      EnergyProof: [
        { name: "producer", type: "address" },
        { name: "amount", type: "uint256" },
        { name: "nonce", type: "uint256" },
        { name: "deadline", type: "uint256" },
      ],
    };

    const latestBlock = await ethers.provider.getBlock("latest");
    const deadline = BigInt(latestBlock!.timestamp) + 3600n;
    const nonce = await token.nonces(producer.address);

    const signature = await oracle.signTypedData(domain, types, {
      producer: producer.address,
      amount: 40n,
      nonce,
      deadline,
    });

    await expect(token.connect(producer).generateEnergyWithProof(40n, deadline, signature))
      .to.emit(token, "EnergyGenerated")
      .withArgs(producer.address, 40n);

    expect(await token.getEnergyBalance(producer.address)).to.equal(40n);
    expect(await token.nonces(producer.address)).to.equal(1n);

    // Replay with same signature must fail
    await expect(
      token.connect(producer).generateEnergyWithProof(40n, deadline, signature)
    ).to.be.revertedWith("Invalid smart meter signature");

    // Signature signed by non-oracle must fail
    const badSig = await attacker.signTypedData(domain, types, {
      producer: producer.address,
      amount: 40n,
      nonce: 1n,
      deadline,
    });
    await expect(
      token.connect(producer).generateEnergyWithProof(40n, deadline, badSig)
    ).to.be.revertedWith("Invalid smart meter signature");
  });

  it("reverts expired EIP-712 proof", async function () {
    const { token, owner, oracle, producer } = await deployFixture();
    await token.connect(owner).setSmartMeterOracle(oracle.address);

    const chainId = (await ethers.provider.getNetwork()).chainId;
    const domain = {
      name: "SolarEnergyToken",
      version: "1",
      chainId,
      verifyingContract: await token.getAddress(),
    };
    const types = {
      EnergyProof: [
        { name: "producer", type: "address" },
        { name: "amount", type: "uint256" },
        { name: "nonce", type: "uint256" },
        { name: "deadline", type: "uint256" },
      ],
    };

    const latestBlock = await ethers.provider.getBlock("latest");
    const expiredDeadline = BigInt(latestBlock!.timestamp) - 10n;
    const sig = await oracle.signTypedData(domain, types, {
      producer: producer.address,
      amount: 10n,
      nonce: 0n,
      deadline: expiredDeadline,
    });

    await expect(
      token.connect(producer).generateEnergyWithProof(10n, expiredDeadline, sig)
    ).to.be.revertedWith("Energy proof expired");
  });
});
