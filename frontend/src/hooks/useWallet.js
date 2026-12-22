import { useState, useCallback, useEffect } from 'react';
import { ethers } from 'ethers';

export const SUPPORTED_NETWORKS = {
  31337: {
    chainIdHex: '0x7a69',
    chainName: 'Hardhat Local',
    rpcUrls: ['http://127.0.0.1:8545'],
    nativeCurrency: { name: 'ETH', symbol: 'ETH', decimals: 18 },
  },
  11155111: {
    chainIdHex: '0xaa36a7',
    chainName: 'Sepolia',
    rpcUrls: ['https://rpc.sepolia.org'],
    blockExplorerUrls: ['https://sepolia.etherscan.io'],
    nativeCurrency: { name: 'SepoliaETH', symbol: 'ETH', decimals: 18 },
  },
};

export function useWallet() {
  const [account, setAccount] = useState(null);
  const [provider, setProvider] = useState(null);
  const [signer, setSigner] = useState(null);
  const [chainId, setChainId] = useState(null);
  const [error, setError] = useState(null);

  const syncWalletState = useCallback(async () => {
    const _provider = new ethers.BrowserProvider(window.ethereum);
    const network = await _provider.getNetwork();
    const _chainId = Number(network.chainId);
    const _signer = await _provider.getSigner();
    const _account = await _signer.getAddress();

    setProvider(_provider);
    setSigner(_signer);
    setAccount(_account);
    setChainId(_chainId);
    setError(null);
  }, []);

  const switchNetwork = useCallback(async (targetChainId) => {
    const target = SUPPORTED_NETWORKS[targetChainId];
    if (!target || !window.ethereum) return;

    try {
      await window.ethereum.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: target.chainIdHex }],
      });
    } catch (switchError) {
      if (switchError.code === 4902) {
        await window.ethereum.request({
          method: 'wallet_addEthereumChain',
          params: [
            {
              chainId: target.chainIdHex,
              chainName: target.chainName,
              rpcUrls: target.rpcUrls,
              blockExplorerUrls: target.blockExplorerUrls,
              nativeCurrency: target.nativeCurrency,
            },
          ],
        });
      } else {
        setError(switchError.message);
      }
    }
  }, []);

  const connectWallet = useCallback(async () => {
    try {
      if (!window.ethereum) {
        setError('MetaMask not found. Please install it from metamask.io');
        return;
      }

      await window.ethereum.request({ method: 'eth_requestAccounts' });
      const _provider = new ethers.BrowserProvider(window.ethereum);
      const network = await _provider.getNetwork();
      const currentChainId = Number(network.chainId);

      // Default to Hardhat Local if user is on an unsupported chain
      if (!SUPPORTED_NETWORKS[currentChainId]) {
        await switchNetwork(31337);
      }

      await syncWalletState();
    } catch (err) {
      setError(err.message);
    }
  }, [switchNetwork, syncWalletState]);

  const disconnectWallet = useCallback(() => {
    setAccount(null);
    setProvider(null);
    setSigner(null);
    setChainId(null);
  }, []);

  // Auto-reconnect if already authorized & subscribe to wallet events cleanly
  useEffect(() => {
    if (!window.ethereum) return;

    window.ethereum
      .request({ method: 'eth_accounts' })
      .then((accounts) => {
        if (accounts.length > 0) {
          syncWalletState().catch(() => {});
        }
      })
      .catch(() => {});

    const handleChainChanged = () => window.location.reload();
    const handleAccountsChanged = (accounts) => {
      if (accounts.length === 0) {
        disconnectWallet();
      } else {
        window.location.reload();
      }
    };

    window.ethereum.on('chainChanged', handleChainChanged);
    window.ethereum.on('accountsChanged', handleAccountsChanged);

    return () => {
      window.ethereum.removeListener('chainChanged', handleChainChanged);
      window.ethereum.removeListener('accountsChanged', handleAccountsChanged);
    };
  }, [syncWalletState, disconnectWallet]);

  const networkName = chainId ? SUPPORTED_NETWORKS[chainId]?.chainName || `Chain #${chainId}` : null;
  const isUnsupportedNetwork = Boolean(chainId && !SUPPORTED_NETWORKS[chainId]);

  return {
    account,
    provider,
    signer,
    chainId,
    networkName,
    isUnsupportedNetwork,
    error,
    connectWallet,
    disconnectWallet,
    switchNetwork,
  };
}
