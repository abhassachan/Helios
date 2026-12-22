import { useState, useCallback, useEffect } from 'react';
import { Toaster, toast } from 'react-hot-toast';
import { ethers } from 'ethers';
import {
  Sun,
  Moon,
  Wallet,
  Zap,
  Store,
  ShoppingBag,
  Gavel,
  Award,
  Globe,
  History,
  BookOpen,
  ArrowRight,
  Leaf,
} from 'lucide-react';
import { useWallet } from './hooks/useWallet';
import { useContractEvents } from './hooks/useContractEvents';
import ProducerPanel from './components/ProducerPanel';
import MarketplacePanel from './components/MarketplacePanel';
import BuyerPanel from './components/BuyerPanel';
import AuctionPanel from './components/AuctionPanel';
import CertificatesPanel from './components/CertificatesPanel';
import ImpactPanel from './components/ImpactPanel';
import TransactionHistory from './components/TransactionHistory';
import FAQPanel from './components/FAQPanel';
import MarketplaceABI from './contracts/Marketplace.json';
import EnergyTokenABI from './contracts/EnergyToken.json';
import addresses from './contracts/addresses';
import './App.css';

function App() {
  const {
    account,
    signer,
    provider,
    chainId,
    networkName,
    isUnsupportedNetwork,
    error,
    connectWallet,
    disconnectWallet,
    switchNetwork,
  } = useWallet();
  const [activeTab, setActiveTab] = useState('producer');
  const [theme, setTheme] = useState(() => localStorage.getItem('solartrade-theme') || 'light');

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('solartrade-theme', theme);
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  const [stats, setStats] = useState({
    totalEnergy: 0,
    totalVolume: 0,
    activeListings: 0,
    yourBalance: 0
  });

  const shortAddress = account
    ? `${account.slice(0, 6)}...${account.slice(-4)}`
    : null;

  // Fetch platform stats
  const fetchStats = useCallback(async () => {
    if (!provider || !account) return;
    try {
      const marketplace = new ethers.Contract(addresses.Marketplace, MarketplaceABI.abi, provider);
      const token = new ethers.Contract(addresses.EnergyToken, EnergyTokenABI.abi, provider);

      const listings = await marketplace.getActiveListings();
      const balance = await token.getEnergyBalance(account);

      // Sum up total energy and volume from all purchase events
      const filter = marketplace.filters.EnergyPurchased();
      const events = await marketplace.queryFilter(filter, 0, 'latest');

      let totalEnergy = 0;
      let totalVolume = 0;
      events.forEach(e => {
        totalEnergy += Number(e.args[3]);
        totalVolume += Number(ethers.formatEther(e.args[4]));
      });

      setStats({
        totalEnergy,
        totalVolume: totalVolume.toFixed(3),
        activeListings: listings.length,
        yourBalance: balance.toString()
      });
    } catch (err) {
      console.error('Stats fetch error:', err);
    }
  }, [provider, account]);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  // Real-time event handlers with toast notifications
  const handleEnergyListed = useCallback((event) => {
    toast.success(`New listing: ${event.amount} kWh @ ${event.pricePerUnit} ETH/kWh`, {
      icon: '📋'
    });
    fetchStats();
  }, [fetchStats]);

  const handleEnergyPurchased = useCallback((event) => {
    toast.success(`${event.amount} kWh sold for ${event.totalPrice} ETH!`, {
      icon: '💰'
    });
    fetchStats();
  }, [fetchStats]);

  const handleListingCancelled = useCallback((event) => {
    toast(`Listing #${event.id} cancelled`, { icon: '❌' });
    fetchStats();
  }, [fetchStats]);

  const handleAuctionCreated = useCallback((event) => {
    toast.success(`New auction: ${event.amount} kWh starting at ${event.startingPrice} ETH`, { icon: '🔨' });
    fetchStats();
  }, [fetchStats]);

  const handleBidPlaced = useCallback((event) => {
    toast.success(`New bid: ${event.bid} ETH on auction #${event.id}`, { icon: '💰' });
    fetchStats();
  }, [fetchStats]);

  const handleAuctionEnded = useCallback((event) => {
    toast.success(`Auction #${event.id} ended! ${event.amount} kWh sold`, { icon: '🏁' });
    fetchStats();
  }, [fetchStats]);

  const handleCertificateMinted = useCallback((event) => {
    toast.success(`🏆 You received Green Energy Certificate #${event.id}!`, { duration: 5000 });
  }, []);

  useContractEvents(provider, {
    onEnergyListed: handleEnergyListed,
    onEnergyPurchased: handleEnergyPurchased,
    onListingCancelled: handleListingCancelled,
    onAuctionCreated: handleAuctionCreated,
    onBidPlaced: handleBidPlaced,
    onAuctionEnded: handleAuctionEnded,
    onCertificateMinted: handleCertificateMinted
  });

  const tabs = [
    { id: 'producer', label: 'Producer', icon: <Zap size={15} />, badge: stats.yourBalance > 0 ? `${stats.yourBalance} kWh` : null },
    { id: 'marketplace', label: 'Marketplace', icon: <Store size={15} />, badge: stats.activeListings > 0 ? stats.activeListings : null },
    { id: 'buy', label: 'Buy Energy', icon: <ShoppingBag size={15} />, badge: null },
    { id: 'auction', label: 'Auctions', icon: <Gavel size={15} />, badge: null },
    { id: 'certificates', label: 'Certificates', icon: <Award size={15} />, badge: null },
    { id: 'impact', label: 'My Impact', icon: <Globe size={15} />, badge: null },
    { id: 'history', label: 'History', icon: <History size={15} />, badge: null },
    { id: 'faq', label: 'Guide', icon: <BookOpen size={15} />, badge: null },
  ];

  return (
    <div className="app">
      {/* Background orbs */}
      <div className="orb orb-1" />
      <div className="orb orb-2" />

      {/* Toast notifications */}
      <Toaster
        position="bottom-right"
        toastOptions={{
          style: {
            background: 'var(--surface)',
            color: 'var(--text)',
            border: '1px solid var(--border)',
            fontFamily: 'Inter, Syne, sans-serif',
            fontSize: '0.88rem',
          },
          success: {
            iconTheme: { primary: 'var(--accent)', secondary: 'var(--accent-fg)' }
          }
        }}
      />

      {/* Header */}
      <header className="app-header">
        <div className="logo">
          <div className="logo-icon">
            <Sun size={19} strokeWidth={2.2} color="#fff" />
          </div>
          <div>
            <div className="logo-text">Solar<span>Trade</span></div>
          </div>
        </div>

        <div className="header-right">
          <button
            className="btn-secondary"
            onClick={toggleTheme}
            title={`Switch to ${theme === 'light' ? 'Dark' : 'Light'} mode`}
            style={{ padding: '6px 12px', borderRadius: '20px', fontSize: '0.78rem' }}
          >
            {theme === 'light' ? <><Moon size={14} /> Dark</> : <><Sun size={14} /> Light</>}
          </button>
          {account && (
            <div className="network-badge" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <div className="dot" style={isUnsupportedNetwork ? { background: '#ff4444' } : undefined} />
              <span>{networkName || 'Unknown'}</span>
              <select
                aria-label="Switch network"
                value={isUnsupportedNetwork ? '' : chainId || ''}
                onChange={(e) => e.target.value && switchNetwork(Number(e.target.value))}
                style={{
                  background: 'transparent',
                  color: 'inherit',
                  border: '1px solid var(--border)',
                  borderRadius: '6px',
                  fontSize: '0.75rem',
                  padding: '2px 6px',
                  cursor: 'pointer',
                }}
              >
                {isUnsupportedNetwork && <option value="">Switch...</option>}
                <option value={31337} style={{ background: 'var(--surface)', color: 'var(--text)' }}>Hardhat Local</option>
                <option value={11155111} style={{ background: 'var(--surface)', color: 'var(--text)' }}>Sepolia</option>
              </select>
            </div>
          )}
          {account ? (
            <>
              <div className="wallet-info" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Wallet size={14} /> {shortAddress}
              </div>
              <button className="btn-disconnect" onClick={disconnectWallet}>
                Disconnect
              </button>
            </>
          ) : (
            <button className="btn-connect" onClick={connectWallet}>
              <Wallet size={16} /> Connect Wallet
            </button>
          )}
        </div>
      </header>

      {error && <div className="error-banner">⚠️ {error}</div>}
      {isUnsupportedNetwork && (
        <div className="error-banner" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
          <span>⚠️ Unsupported network ({networkName}). Switch to Hardhat Local or Sepolia.</span>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button className="btn-secondary" onClick={() => switchNetwork(31337)}>Hardhat Local</button>
            <button className="btn-secondary" onClick={() => switchNetwork(11155111)}>Sepolia</button>
          </div>
        </div>
      )}

      {account ? (
        <>
          {/* Stats Bar */}
          <div className="stats-bar">
            <div className="stat-item">
              <div className="stat-label">Total Energy Traded</div>
              <div className="stat-value green">{stats.totalEnergy} kWh</div>
              <div className="stat-sub">all time</div>
            </div>
            <div className="stat-item">
              <div className="stat-label">Total Volume</div>
              <div className="stat-value blue">{stats.totalVolume} ETH</div>
              <div className="stat-sub">all time</div>
            </div>
            <div className="stat-item">
              <div className="stat-label">Active Listings</div>
              <div className="stat-value orange">{stats.activeListings}</div>
              <div className="stat-sub">available now</div>
            </div>
            <div className="stat-item">
              <div className="stat-label">Your Balance</div>
              <div className="stat-value yellow">{stats.yourBalance} kWh</div>
              <div className="stat-sub">{shortAddress}</div>
            </div>
          </div>

          {/* Tabs */}
          <div className="tabs">
            {tabs.map(tab => (
              <button
                key={tab.id}
                className={`tab ${activeTab === tab.id ? 'active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.icon} {tab.label}
                {tab.badge && <span className="tab-badge">{tab.badge}</span>}
              </button>
            ))}
          </div>

          {/* Tab Content */}
          <main className="app-main">
            {activeTab === 'producer' && (
              <ProducerPanel
                signer={signer}
                account={account}
                onSuccess={fetchStats}
              />
            )}
            {activeTab === 'marketplace' && (
              <MarketplacePanel
                signer={signer}
                account={account}
                provider={provider}
                onSuccess={fetchStats}
              />
            )}
            {activeTab === 'buy' && (
              <BuyerPanel
                signer={signer}
                account={account}
                provider={provider}
                onSuccess={fetchStats}
              />
            )}
            {activeTab === 'auction' && (
              <AuctionPanel
                signer={signer}
                account={account}
                provider={provider}
                onSuccess={fetchStats}
              />
            )}
            {activeTab === 'certificates' && (
              <CertificatesPanel
                provider={provider}
                account={account}
              />
            )}
            {activeTab === 'impact' && (
              <ImpactPanel
                provider={provider}
                account={account}
              />
            )}
            {activeTab === 'history' && (
              <TransactionHistory provider={provider} />
            )}
            {activeTab === 'faq' && (
              <FAQPanel />
            )}
          </main>
        </>
      ) : (
        <div className="welcome">
          <div className="welcome-icon">
            <Sun size={28} strokeWidth={1.9} />
          </div>
          <h2>Share & Trade <span>Rooftop Solar</span></h2>
          <p>
            Sell your extra sunlight to neighbors or buy clean local solar energy —
            directly, transparently, and with no middlemen.
          </p>
          <button className="btn-connect welcome-cta" onClick={connectWallet}>
            <Wallet size={17} /> Connect Wallet <ArrowRight size={16} />
          </button>

          <div className="welcome-features">
            <div className="welcome-feature-card">
              <div className="feature-icon-box">
                <Sun size={18} strokeWidth={2} />
              </div>
              <strong>Mint Surplus Solar</strong>
              <span>Turn extra rooftop solar power into clean energy credits (1 token = 1 kWh).</span>
            </div>
            <div className="welcome-feature-card">
              <div className="feature-icon-box">
                <Zap size={18} strokeWidth={2} />
              </div>
              <strong>Buy or Bid Locally</strong>
              <span>Purchase clean energy at fixed prices or join live community auctions.</span>
            </div>
            <div className="welcome-feature-card">
              <div className="feature-icon-box">
                <Leaf size={18} strokeWidth={2} />
              </div>
              <strong>Green Certificates</strong>
              <span>Earn a verified solar certificate every time you buy renewable power.</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;