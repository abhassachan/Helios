import { useState, useCallback, useEffect } from 'react';
import { Toaster, toast } from 'react-hot-toast';
import { ethers } from 'ethers';
import {
  LayoutDashboard,
  Zap,
  Store,
  ShoppingBag,
  Gavel,
  Award,
  Globe,
  History,
  BookOpen,
  Wallet,
} from 'lucide-react';
import { useWallet } from './hooks/useWallet';
import { useContractEvents } from './hooks/useContractEvents';
import HeliosLanding from './components/HeliosLanding';
import HeliosDashboard from './components/HeliosDashboard';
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
import EnergyCertificateABI from './contracts/EnergyCertificate.json';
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

  const [activeTab, setActiveTab] = useState('dashboard');
  const [showExchange, setShowExchange] = useState(false);
  const [animateFromHome, setAnimateFromHome] = useState(false);
  const [theme] = useState('dark');

  // Portfolio state (synced with on-chain contracts when connected)
  const [ethBalance, setEthBalance] = useState(1.42);
  const [enrgBalance, setEnrgBalance] = useState(248);
  const [totalGenerated, setTotalGenerated] = useState(1420);
  const [recCount, setRecCount] = useState(3);
  const [minting, setMinting] = useState(false);
  const [dashboardFeedback, setDashboardFeedback] = useState('');

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  useEffect(() => {
    if (account) {
      setShowExchange(true);
    }
  }, [account]);

  const enterExchange = useCallback((targetTab = 'dashboard') => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!reduced) {
      document.documentElement.classList.add('from-home-enter');
      setAnimateFromHome(true);
    }
    setActiveTab(targetTab);
    setShowExchange(true);
  }, []);

  const handleEnterComplete = useCallback(() => {
    setAnimateFromHome(false);
    document.documentElement.classList.remove('from-home-enter');
  }, []);

  const [stats, setStats] = useState({
    totalEnergy: 0,
    totalVolume: 0,
    activeListings: 0,
    yourBalance: 0,
  });

  const shortAddress = account
    ? `${account.slice(0, 6)}...${account.slice(-4)}`
    : null;

  const fetchStats = useCallback(async () => {
    if (!provider || !account) return;
    try {
      const marketplace = new ethers.Contract(addresses.Marketplace, MarketplaceABI.abi, provider);
      const token = new ethers.Contract(addresses.EnergyToken, EnergyTokenABI.abi, provider);
      const certContract = new ethers.Contract(addresses.EnergyCertificate, EnergyCertificateABI.abi, provider);

      const [listings, balance, generated, ethWei, nftCount] = await Promise.all([
        marketplace.getActiveListings().catch(() => []),
        token.getEnergyBalance(account).catch(() => 0n),
        token.energyGenerated(account).catch(() => 0n),
        provider.getBalance(account).catch(() => 0n),
        certContract.balanceOf(account).catch(() => 0n),
      ]);

      const filter = marketplace.filters.EnergyPurchased();
      const events = await marketplace.queryFilter(filter, 0, 'latest').catch(() => []);

      let totalEnergy = 0;
      let totalVolume = 0;
      events.forEach((e) => {
        totalEnergy += Number(e.args[3]);
        totalVolume += Number(ethers.formatEther(e.args[4]));
      });

      setStats({
        totalEnergy,
        totalVolume: totalVolume.toFixed(3),
        activeListings: listings.length,
        yourBalance: balance.toString(),
      });

      setEthBalance(Number(ethers.formatEther(ethWei)));
      setEnrgBalance(Number(balance));
      setTotalGenerated(Number(generated));
      setRecCount(Number(nftCount));
    } catch (err) {
      console.error('Stats fetch error:', err);
    }
  }, [provider, account]);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  const handleEnergyListed = useCallback((event) => {
    toast.success(`New listing: ${event.amount} kWh @ ${event.pricePerUnit} ETH/kWh`, { icon: '📋' });
    fetchStats();
  }, [fetchStats]);

  const handleEnergyPurchased = useCallback((event) => {
    toast.success(`${event.amount} kWh sold for ${event.totalPrice} ETH!`, { icon: '💰' });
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
    fetchStats();
  }, [fetchStats]);

  useContractEvents(provider, {
    onEnergyListed: handleEnergyListed,
    onEnergyPurchased: handleEnergyPurchased,
    onListingCancelled: handleListingCancelled,
    onAuctionCreated: handleAuctionCreated,
    onBidPlaced: handleBidPlaced,
    onAuctionEnded: handleAuctionEnded,
    onCertificateMinted: handleCertificateMinted,
  });

  const handleMintEnrg = async () => {
    if (signer && account) {
      setMinting(true);
      try {
        const token = new ethers.Contract(addresses.EnergyToken, EnergyTokenABI.abi, signer);
        const tx = await token.generateEnergy(25);
        await tx.wait();
        setDashboardFeedback('Minted 25 ENRG (25 kWh) via EnergyToken.generateEnergy().');
        toast.success('Minted 25 ENRG on-chain!');
        fetchStats();
      } catch (err) {
        toast.error(err?.reason || err?.message || 'Mint failed');
      } finally {
        setMinting(false);
      }
      return;
    }

    setEnrgBalance((prev) => prev + 25);
    setTotalGenerated((prev) => prev + 25);
    setDashboardFeedback('Minted 25 ENRG (25 kWh) via EnergyToken.generateEnergy().');
    toast.success('Minted 25 ENRG!');
  };

  const handlePortfolioChange = ({ ethDelta = 0, enrgDelta = 0, recDelta = 0 }) => {
    setEthBalance((prev) => Math.max(0, prev + ethDelta));
    setEnrgBalance((prev) => Math.max(0, prev + enrgDelta));
    setRecCount((prev) => Math.max(0, prev + recDelta));
  };

  const tabs = [
    { id: 'dashboard', label: 'Command Center', icon: <LayoutDashboard size={15} />, badge: null },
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
    <div className="min-h-screen bg-dark-surface text-dark-on-surface font-body">
      <Toaster
        position="bottom-right"
        toastOptions={{
          style: {
            background: '#231A13',
            color: '#F2DFD3',
            border: '1px solid #554336',
            fontFamily: 'Montserrat, Syne, sans-serif',
            fontSize: '0.88rem',
          },
        }}
      />

      {showExchange ? (
        <div className="min-h-screen flex flex-col max-w-[1440px] mx-auto border-x border-dark-outline-variant bg-dark-surface">
          {/* Top Solar-Orbit Telemetry Header */}
          <header className="zone-top-enter border-b border-dark-outline-variant bg-dark-surface-container-lowest px-gutter-lg py-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
            <div className="flex items-center gap-gutter-md">
              <button
                type="button"
                onClick={() => {
                  handleEnterComplete();
                  setShowExchange(false);
                }}
                title="Back to Helios Homepage"
                className="flex items-center gap-gutter-sm bg-transparent border-0 cursor-pointer text-left p-0"
              >
                <svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true" className="shrink-0">
                  <circle
                    cx="16"
                    cy="16"
                    r="14"
                    stroke="#554336"
                    strokeWidth="1.25"
                    strokeDasharray="3 2"
                    className="anim-orbit-slow"
                    style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
                  />
                  <circle cx="16" cy="16" r="9" stroke="#FFB77D" strokeWidth="1.5" />
                  <circle cx="16" cy="16" r="4.5" fill="#FA9129" />
                  <circle
                    cx="25"
                    cy="16"
                    r="2.25"
                    fill="#80D5CB"
                    className="anim-corona"
                    style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
                  />
                </svg>
                <div>
                  <span className="font-headline text-title-lg text-dark-on-surface tracking-tight">
                    Helios
                  </span>
                  <p className="font-mono text-mono-sm text-dark-on-surface-variant">
                    SOLAR EXCHANGE
                  </p>
                </div>
              </button>

              <div className="hidden lg:flex items-center gap-gutter-lg border-l border-dark-outline-variant pl-gutter-lg">
                <div className="flex flex-col">
                  <span className="font-label text-label-sm text-dark-on-surface-variant uppercase">
                    ENRG Balance
                  </span>
                  <span className="font-mono text-mono-md text-dark-primary tabular-nums">
                    {enrgBalance.toFixed(0)} kWh
                  </span>
                </div>
                <div className="flex flex-col">
                  <span className="font-label text-label-sm text-dark-on-surface-variant uppercase">
                    Avg Listing
                  </span>
                  <span className="font-mono text-mono-md text-dark-on-surface tabular-nums">
                    0.0008 ETH/kWh
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-gutter-sm">
              <div className="hidden sm:flex items-center gap-gutter-sm px-gutter-md py-gutter-xs rounded border border-dark-outline-variant bg-dark-surface-container-low">
                <span className="w-2 h-2 rounded-full bg-dark-secondary" aria-hidden="true" />
                <span className="font-mono text-mono-sm text-dark-on-surface tabular-nums">
                  {shortAddress || '0x71C...9A2'} · {ethBalance.toFixed(4)} ETH
                </span>
              </div>

              {account ? (
                <>
                  <select
                    aria-label="Switch network"
                    value={isUnsupportedNetwork ? '' : chainId || ''}
                    onChange={(e) => e.target.value && switchNetwork(Number(e.target.value))}
                    className="bg-dark-surface-container-low text-dark-on-surface border border-dark-outline-variant rounded px-gutter-sm py-gutter-xs font-mono text-mono-sm cursor-pointer"
                  >
                    {isUnsupportedNetwork && <option value="">Switch...</option>}
                    <option value={31337}>Hardhat Local</option>
                    <option value={11155111}>Sepolia</option>
                  </select>
                  <button
                    type="button"
                    onClick={disconnectWallet}
                    className="btn-3d px-gutter-sm py-gutter-xs rounded border border-dark-outline-variant bg-dark-surface-container text-dark-on-surface-variant hover:text-dark-on-surface font-label text-label-sm"
                  >
                    Disconnect
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={connectWallet}
                  className="btn-3d inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded border border-dark-outline-variant bg-dark-surface-container text-dark-on-surface font-label text-label-sm hover:border-dark-primary"
                >
                  <Wallet size={14} /> Connect Wallet
                </button>
              )}

              <button
                type="button"
                disabled={minting}
                onClick={handleMintEnrg}
                className="btn-3d inline-flex items-center justify-center gap-gutter-sm bg-dark-secondary text-dark-on-secondary px-gutter-md py-gutter-sm rounded border border-dark-secondary font-label text-label-lg hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dark-secondary disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  wb_sunny
                </span>
                <span>{minting ? 'Minting...' : 'Mint ENRG'}</span>
              </button>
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

          {/* Sub-navigation between HeliosGrid Command Center & On-Chain Contract Panels */}
          <nav
            aria-label="Exchange Views"
            className="border-b border-dark-outline-variant bg-dark-surface-container-low px-gutter-lg py-gutter-xs flex items-center gap-gutter-xs overflow-x-auto"
          >
            {tabs.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-sm font-label text-label-sm whitespace-nowrap transition-colors duration-state-change ${
                    isActive
                      ? 'bg-dark-surface-container-high text-dark-primary border border-dark-outline-variant'
                      : 'text-dark-on-surface-variant hover:text-dark-on-surface border border-transparent'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                  {tab.badge && <span className="tab-badge">{tab.badge}</span>}
                </button>
              );
            })}
          </nav>

          {activeTab === 'dashboard' ? (
            <HeliosDashboard
              account={account}
              shortAddress={shortAddress}
              provider={provider}
              signer={signer}
              ethBalance={ethBalance}
              enrgBalance={enrgBalance}
              totalGenerated={totalGenerated}
              recCount={recCount}
              onPortfolioChange={handlePortfolioChange}
              onContractSuccess={fetchStats}
              onOpenAuctions={() => setActiveTab('auction')}
              animateFromHome={animateFromHome}
              onEnterComplete={handleEnterComplete}
              tradeFeedback={dashboardFeedback}
              onSelectFeedback={setDashboardFeedback}
            />
          ) : (
            <main className="app-main flex-1">
              {!account && activeTab !== 'faq' && activeTab !== 'history' ? (
                <div className="bg-dark-surface-container-low border border-dark-outline-variant rounded p-gutter-xl text-center flex flex-col items-center gap-gutter-md max-w-lg mx-auto my-gutter-xl">
                  <h2 className="font-headline text-title-lg text-dark-on-surface">
                    Connect Your Wallet for On-Chain Settlement
                  </h2>
                  <p className="font-body text-body-md text-dark-on-surface-variant">
                    Connect MetaMask to mint ENRG tokens, list energy, place bids, or inspect your REC certificates.
                  </p>
                  <button
                    type="button"
                    onClick={connectWallet}
                    className="btn-3d inline-flex items-center gap-gutter-sm bg-dark-primary text-dark-on-primary px-gutter-lg py-gutter-sm rounded border border-dark-primary font-label text-label-lg"
                  >
                    <Wallet size={16} /> Connect Wallet
                  </button>
                </div>
              ) : (
                <>
                  {activeTab === 'producer' && (
                    <ProducerPanel signer={signer} account={account} onSuccess={fetchStats} />
                  )}
                  {activeTab === 'marketplace' && (
                    <MarketplacePanel signer={signer} account={account} provider={provider} onSuccess={fetchStats} />
                  )}
                  {activeTab === 'buy' && (
                    <BuyerPanel signer={signer} account={account} provider={provider} onSuccess={fetchStats} />
                  )}
                  {activeTab === 'auction' && (
                    <AuctionPanel signer={signer} account={account} provider={provider} onSuccess={fetchStats} />
                  )}
                  {activeTab === 'certificates' && (
                    <CertificatesPanel provider={provider} account={account} />
                  )}
                  {activeTab === 'impact' && (
                    <ImpactPanel provider={provider} account={account} />
                  )}
                  {activeTab === 'history' && <TransactionHistory provider={provider} />}
                  {activeTab === 'faq' && <FAQPanel />}
                </>
              )}
            </main>
          )}
        </div>
      ) : (
        <>
          {error && <div className="error-banner">⚠️ {error}</div>}
          <HeliosLanding
            account={account}
            shortAddress={shortAddress}
            stats={stats}
            onConnectWallet={connectWallet}
            onLaunchExchange={() => enterExchange('dashboard')}
            onBrowseAuctions={() => enterExchange('dashboard')}
          />
        </>
      )}
    </div>
  );
}

export default App;
