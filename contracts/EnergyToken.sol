// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/**
 * @title EnergyToken
 * @dev Each token = 1 kWh of solar energy.
 * Supports both open demo minting and EIP-712 smart-meter oracle signature verification.
 */
contract EnergyToken is ERC20, Ownable, EIP712 {
    using ECDSA for bytes32;

    bytes32 public constant ENERGY_PROOF_TYPEHASH =
        keccak256("EnergyProof(address producer,uint256 amount,uint256 nonce,uint256 deadline)");

    // Track each user's total energy generated (in kWh)
    mapping(address => uint256) public energyGenerated;
    // Per-producer nonce to prevent EIP-712 signature replay
    mapping(address => uint256) public nonces;

    address public smartMeterOracle;
    bool public requireOracleProof;

    event EnergyGenerated(address indexed producer, uint256 amount);
    event SmartMeterOracleUpdated(address indexed oldOracle, address indexed newOracle);
    event OracleRequirementUpdated(bool required);

    constructor()
        ERC20("EnergyToken", "ENRG")
        Ownable(msg.sender)
        EIP712("SolarEnergyToken", "1")
    {
        smartMeterOracle = msg.sender;
        requireOracleProof = false;
    }

    /**
     * @dev Update the authorized smart-meter oracle signer
     */
    function setSmartMeterOracle(address _oracle) external onlyOwner {
        require(_oracle != address(0), "Invalid oracle address");
        emit SmartMeterOracleUpdated(smartMeterOracle, _oracle);
        smartMeterOracle = _oracle;
    }

    /**
     * @dev Toggle whether oracle proof is mandatory for minting
     */
    function setOracleVerification(bool _required) external onlyOwner {
        requireOracleProof = _required;
        emit OracleRequirementUpdated(_required);
    }

    /**
     * @dev Prosumer calls this to mint tokens when oracle proof is not enforced (demo mode)
     * @param amount Number of kWh tokens to mint
     */
    function generateEnergy(uint256 amount) external {
        require(!requireOracleProof, "Oracle signature required");
        require(amount > 0, "Amount must be greater than 0");

        _mintEnergy(msg.sender, amount);
    }

    /**
     * @dev Mint tokens using an EIP-712 signed proof from the authorized smart-meter oracle
     * @param amount Number of kWh tokens to mint
     * @param deadline Unix timestamp after which the signature expires
     * @param signature EIP-712 signature from smartMeterOracle
     */
    function generateEnergyWithProof(
        uint256 amount,
        uint256 deadline,
        bytes calldata signature
    ) external {
        require(amount > 0, "Amount must be greater than 0");
        require(block.timestamp <= deadline, "Energy proof expired");

        uint256 currentNonce = nonces[msg.sender];
        bytes32 structHash = keccak256(
            abi.encode(ENERGY_PROOF_TYPEHASH, msg.sender, amount, currentNonce, deadline)
        );
        bytes32 digest = _hashTypedDataV4(structHash);
        address signer = ECDSA.recover(digest, signature);
        require(signer == smartMeterOracle, "Invalid smart meter signature");

        nonces[msg.sender] = currentNonce + 1;
        _mintEnergy(msg.sender, amount);
    }

    function _mintEnergy(address producer, uint256 amount) internal {
        _mint(producer, amount * 10 ** decimals());
        energyGenerated[producer] += amount;
        emit EnergyGenerated(producer, amount);
    }

    /**
     * @dev Returns token balance in readable kWh (without decimals)
     */
    function getEnergyBalance(address account) external view returns (uint256) {
        return balanceOf(account) / 10 ** decimals();
    }
}
