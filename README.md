# SolarTrade — Decentralized P2P Solar Energy Trading Platform

A full-stack Web3 decentralized application (dApp) enabling rooftop solar prosumers to tokenize surplus solar power into **1 kWh ERC-20 tokens (`ENRG`)**, trade via fixed-price listings or timed English auctions, and automatically mint **on-chain dynamic SVG Green Energy Certificates (`REC` ERC-721 NFTs)**.

---

## Architecture & Smart Contracts

| Contract | Standard / Pattern | Key Features |
|---|---|---|
| [`EnergyToken.sol`](contracts/EnergyToken.sol) | ERC-20, `Ownable`, `EIP712` | `1 ENRG = 1 kWh`; supports demo minting and **EIP-712 smart-meter oracle signature verification** (`generateEnergyWithProof`) with per-producer nonces against replay attacks. |
| [`Marketplace.sol`](contracts/Marketplace.sol) | `Ownable`, `ReentrancyGuard`, `SafeERC20` | Escrow-backed fixed-price listings, partial purchases with automatic excess-ETH refunds, configurable protocol fees (capped at 5%), and automatic `REC` NFT minting. |
| [`EnergyAuction.sol`](contracts/EnergyAuction.sol) | `Ownable`, `ReentrancyGuard`, `SafeERC20` | Timed English auctions (up to 24h) using the **Pull-over-Push** `pendingReturns` + `withdrawPendingReturn()` pattern to prevent outbid Denial-of-Service attacks. |
| [`EnergyCertificate.sol`](contracts/EnergyCertificate.sol) | ERC-721, `Base64`, `Ownable` | 100% on-chain SVG & JSON metadata (`tokenURI`) with 4 visual tiers based on kWh purchased: **Bronze** (≤50), **Silver** (≤200), **Gold** (≤500), and **Diamond** (>500). |

---

## Tech Stack

- **Smart Contracts:** Solidity `0.8.28`, OpenZeppelin Contracts `v5.6`, Hardhat `v3`, Hardhat Ignition
- **Testing & CI:** Mocha, Chai, Ethers `v6`, Foundry `forge-std` fuzzing (`256` runs per property), GitHub Actions CI
- **Frontend:** React `19`, Ethers.js `v6`, `lucide-react`, `react-hot-toast`
- **Networks:** Hardhat Local (`31337`) & Ethereum Sepolia (`11155111`)

---

## Getting Started

### 1. Install Dependencies
```bash
npm install
npm install --prefix frontend
```

### 2. Run Unit & Fuzz Tests
```bash
npx hardhat test
```
Runs both the **Solidity fuzz test suite** (`test/SolarFuzz.t.sol`) and the **Mocha/Chai integration suite** (`test/*.ts`).

### 3. Local Development
Start a local Hardhat node, deploy all 4 contracts, and launch the React frontend:
```bash
# Terminal 1: Start local blockchain
npx hardhat node

# Terminal 2: Deploy contracts & sync ABIs/addresses to frontend
npm run deploy

# Terminal 3: Start React app (http://localhost:3000)
npm start --prefix frontend
```

---

## Deploying & Verifying on Ethereum Sepolia

1. Configure your Hardhat keystore variables (never commit private keys to git):
```bash
npx hardhat keystore set SEPOLIA_RPC_URL
npx hardhat keystore set SEPOLIA_PRIVATE_KEY
npx hardhat keystore set ETHERSCAN_API_KEY
```
2. Deploy, verify on Etherscan, and sync Sepolia addresses to the frontend:
```bash
npm run deploy:sepolia
```
3. Switch the network dropdown in the SolarTrade header to **Sepolia** and connect MetaMask.
