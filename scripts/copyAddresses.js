import fs from 'fs';

const chainId = process.argv[2] || '31337';
const addressFile = `./ignition/deployments/chain-${chainId}/deployed_addresses.json`;

if (fs.existsSync(addressFile)) {
  const addresses = JSON.parse(fs.readFileSync(addressFile, 'utf8'));

  const output = `const addresses = {
  EnergyToken: "${addresses['DeployModule#EnergyToken']}",
  Marketplace: "${addresses['DeployModule#Marketplace']}",
  EnergyAuction: "${addresses['DeployModule#EnergyAuction']}",
  EnergyCertificate: "${addresses['DeployModule#EnergyCertificate']}"
};

export default addresses;
`;

  fs.writeFileSync('./frontend/src/contracts/addresses.js', output);
  console.log(`✅ Addresses updated for chain-${chainId}!`);
  console.log('EnergyToken:', addresses['DeployModule#EnergyToken']);
  console.log('Marketplace:', addresses['DeployModule#Marketplace']);
  console.log('EnergyAuction:', addresses['DeployModule#EnergyAuction']);
  console.log('EnergyCertificate:', addresses['DeployModule#EnergyCertificate']);
} else {
  console.warn(`⚠️ No deployment file found at ${addressFile}`);
}

// Sync compiled ABIs to frontend/src/contracts/
const contracts = ['EnergyToken', 'Marketplace', 'EnergyAuction', 'EnergyCertificate'];
for (const name of contracts) {
  const artifactPath = `./artifacts/contracts/${name}.sol/${name}.json`;
  if (fs.existsSync(artifactPath)) {
    fs.copyFileSync(artifactPath, `./frontend/src/contracts/${name}.json`);
    console.log(`✅ Synced ABI: ${name}.json`);
  }
}
