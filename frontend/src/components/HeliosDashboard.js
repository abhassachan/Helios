import { useState, useEffect, useCallback, useMemo } from 'react';
import { ethers } from 'ethers';
import SunObservatory3D from './SunObservatory3D';
import MarketplaceABI from '../contracts/Marketplace.json';
import EnergyTokenABI from '../contracts/EnergyToken.json';
import EnergyAuctionABI from '../contracts/EnergyAuction.json';
import addresses from '../contracts/addresses';

const FALLBACK_ASKS = [
  { id: 'ask-1', listingId: null, side: 'buy', price: 0.00082, kwh: 42.0, name: 'Marketplace.sol · #102' },
  { id: 'ask-2', listingId: null, side: 'buy', price: 0.00080, kwh: 64.5, name: 'Marketplace.sol · #104' },
  { id: 'ask-3', listingId: null, side: 'buy', price: 0.00078, kwh: 34.5, name: 'Marketplace.sol · #108' },
];

const FALLBACK_BIDS = [
  { id: 'bid-1', side: 'sell', price: 0.00075, kwh: 82.0, name: 'List ENRG · 0.00075' },
  { id: 'bid-2', side: 'sell', price: 0.00072, kwh: 55.0, name: 'List ENRG · 0.00072' },
  { id: 'bid-3', side: 'sell', price: 0.00070, kwh: 19.2, name: 'List ENRG · 0.00070' },
];

const FALLBACK_MARKET_ROWS = [
  {
    id: 'listing-104',
    type: 'buy',
    listingId: null,
    title: 'Listing #104 · Marketplace.sol',
    subtitle: 'Seller 0x94A...2F1 · Fixed Price',
    amountLabel: '50 ENRG',
    priceLabel: '0.00080 ETH/kWh',
    actionLabel: 'Buy',
    shortTitle: 'Marketplace.sol · #104',
    price: 0.0008,
    kwh: 50,
    searchText: 'Listing #104 Marketplace.sol Seller 0x94A',
  },
  {
    id: 'auction-12',
    type: 'bid',
    listingId: null,
    title: 'Auction #12 · EnergyAuction.sol',
    subtitle: 'Ends in 04h 18m · Top Bid',
    amountLabel: '120 ENRG',
    priceLabel: '0.0920 ETH',
    actionLabel: 'Bid',
    shortTitle: 'EnergyAuction.sol · #12',
    price: 0.00077,
    kwh: 120,
    searchText: 'Auction #12 EnergyAuction.sol Timed Bid',
  },
  {
    id: 'listing-108',
    type: 'buy',
    listingId: null,
    title: 'Listing #108 · Marketplace.sol',
    subtitle: 'Seller 0x3E8...7C4 · Fixed Price',
    amountLabel: '250 ENRG',
    priceLabel: '0.00078 ETH/kWh',
    actionLabel: 'Buy',
    shortTitle: 'Marketplace.sol · #108',
    price: 0.00078,
    kwh: 250,
    searchText: 'Listing #108 Marketplace.sol Seller 0x3E8',
  },
];

function getRecTier(kwh) {
  if (kwh > 500) return 'Diamond · >500 kWh';
  if (kwh > 200) return 'Gold · ≤500 kWh';
  if (kwh > 50) return 'Silver · ≤200 kWh';
  return 'Bronze · ≤50 kWh';
}

export default function HeliosDashboard({
  account,
  shortAddress,
  provider,
  signer,
  ethBalance,
  enrgBalance,
  totalGenerated,
  recCount,
  onPortfolioChange,
  onContractSuccess,
  onOpenAuctions,
  animateFromHome,
  onEnterComplete,
  tradeFeedback,
  onSelectFeedback,
}) {
  const [liveAsks, setLiveAsks] = useState(null);
  const [liveMarketRows, setLiveMarketRows] = useState(null);
  const [liveAuctionCount, setLiveAuctionCount] = useState(4);
  const [liveListingCount, setLiveListingCount] = useState(18);
  const [poolQuery, setPoolQuery] = useState('');

  const [tradeMode, setTradeMode] = useState('buy');
  const [currentRate, setCurrentRate] = useState(0.0008);
  const [selectedListingId, setSelectedListingId] = useState(null);
  const [sourceLabel, setSourceLabel] = useState('Marketplace.sol · #104');
  const [hintMaxKwh, setHintMaxKwh] = useState('64.5');
  const [kwhValue, setKwhValue] = useState('25.00');
  const [localFeedback, setLocalFeedback] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalStep, setModalStep] = useState('review'); // 'review' | 'success'
  const [successSummary, setSuccessSummary] = useState('');
  const [successContract, setSuccessContract] = useState('Marketplace.sol · EnergyCertificate Minted');

  const pins = useMemo(
    () => [
      {
        id: 'listings',
        label: `Active Listings · ${liveListingCount}`,
        lat: 20,
        lon: 24,
        dotColorClass: 'bg-dark-secondary',
        title: `Marketplace.sol · ${liveListingCount} Active Listings`,
        stat: '0.0008 ETH/kWh Avg · Fixed Price',
        desc: 'Direct P2P ENRG token listings settled in ETH with instant partial or full fills.',
      },
      {
        id: 'auctions',
        label: `Active Auctions · ${liveAuctionCount}`,
        lat: -12,
        lon: -36,
        dotColorClass: 'bg-corona-amber',
        title: `EnergyAuction.sol · ${liveAuctionCount} Live Auctions`,
        stat: 'Up to 24h Timed English Auctions',
        desc: 'Competitive ETH bidding for solar kWh blocks with automatic outbid refunds.',
      },
      {
        id: 'recs',
        label: `REC NFTs · ${recCount} Minted`,
        lat: -26,
        lon: 46,
        dotColorClass: 'bg-solar-gold',
        title: `EnergyCertificate.sol · ${recCount} REC NFTs`,
        stat: 'Bronze → Diamond ERC-721 Tiers',
        desc: 'Renewable energy certificates auto-minted on Marketplace purchase or Auction win.',
      },
    ],
    [liveListingCount, liveAuctionCount, recCount]
  );

  const [selectedPinId, setSelectedPinId] = useState('listings');
  const selectedPin = pins.find((p) => p.id === selectedPinId) || pins[0];

  // Fetch live Marketplace & EnergyAuction data when provider is connected
  const fetchOnChainBook = useCallback(async () => {
    if (!provider) return;
    try {
      const marketplace = new ethers.Contract(addresses.Marketplace, MarketplaceABI.abi, provider);
      const auctionContract = new ethers.Contract(addresses.EnergyAuction, EnergyAuctionABI.abi, provider);

      const [activeListings, activeAuctions] = await Promise.all([
        marketplace.getActiveListings().catch(() => []),
        auctionContract.getActiveAuctions().catch(() => []),
      ]);

      setLiveListingCount(activeListings.length);
      setLiveAuctionCount(activeAuctions.length);

      if (activeListings.length > 0) {
        const mappedAsks = activeListings.slice(0, 3).map((l) => {
          const id = Number(l.id);
          const kwh = Number(l.amount);
          const price = Number(ethers.formatEther(l.pricePerUnit));
          return {
            id: `ask-${id}`,
            listingId: id,
            side: 'buy',
            price,
            kwh,
            name: `Marketplace.sol · #${id}`,
          };
        });
        setLiveAsks(mappedAsks);

        const listingRows = activeListings.map((l) => {
          const id = Number(l.id);
          const kwh = Number(l.amount);
          const price = Number(ethers.formatEther(l.pricePerUnit));
          const sellerShort = `${l.seller.slice(0, 5)}...${l.seller.slice(-3)}`;
          return {
            id: `listing-${id}`,
            type: 'buy',
            listingId: id,
            title: `Listing #${id} · Marketplace.sol`,
            subtitle: `Seller ${sellerShort} · Fixed Price`,
            amountLabel: `${kwh} ENRG`,
            priceLabel: `${price.toFixed(5)} ETH/kWh`,
            actionLabel: 'Buy',
            shortTitle: `Marketplace.sol · #${id}`,
            price,
            kwh,
            searchText: `Listing #${id} Marketplace.sol Seller ${l.seller}`,
          };
        });

        const auctionRows = activeAuctions.map((a) => {
          const id = Number(a.id);
          const kwh = Number(a.tokenAmount);
          const bidEth = Number(ethers.formatEther(a.highestBid > 0 ? a.highestBid : a.startingPrice));
          return {
            id: `auction-${id}`,
            type: 'bid',
            listingId: null,
            title: `Auction #${id} · EnergyAuction.sol`,
            subtitle: 'Timed English Auction',
            amountLabel: `${kwh} ENRG`,
            priceLabel: `${bidEth.toFixed(4)} ETH`,
            actionLabel: 'Bid',
            shortTitle: `EnergyAuction.sol · #${id}`,
            price: kwh > 0 ? bidEth / kwh : 0.0008,
            kwh,
            searchText: `Auction #${id} EnergyAuction.sol Timed Bid`,
          };
        });

        setLiveMarketRows([...listingRows, ...auctionRows]);
      }
    } catch {
      // Keep fallback rows if local chain is not running
    }
  }, [provider]);

  useEffect(() => {
    fetchOnChainBook();
  }, [fetchOnChainBook]);

  // 3D card pointer tilt
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const cards = Array.from(document.querySelectorAll('.card-3d'));
    const handlers = cards.map((card) => {
      const onMove = (e) => {
        const rect = card.getBoundingClientRect();
        const x = (e.clientX - rect.left) / rect.width - 0.5;
        const y = (e.clientY - rect.top) / rect.height - 0.5;
        card.style.setProperty('--rx', `${(-y * 5).toFixed(2)}deg`);
        card.style.setProperty('--ry', `${(x * 5).toFixed(2)}deg`);
      };
      const onLeave = () => {
        card.style.setProperty('--rx', '0deg');
        card.style.setProperty('--ry', '0deg');
      };
      card.addEventListener('pointermove', onMove);
      card.addEventListener('pointerleave', onLeave);
      return { card, onMove, onLeave };
    });
    return () => {
      handlers.forEach(({ card, onMove, onLeave }) => {
        card.removeEventListener('pointermove', onMove);
        card.removeEventListener('pointerleave', onLeave);
      });
    };
  }, []);

  // Escape key closes modal
  useEffect(() => {
    if (!modalOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setModalOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [modalOpen]);

  const asks = liveAsks || FALLBACK_ASKS;
  const bids = FALLBACK_BIDS;
  const marketRows = liveMarketRows || FALLBACK_MARKET_ROWS;

  const kwhNum = Math.max(0, parseFloat(kwhValue) || 0);
  const totalEth = kwhNum * currentRate;
  const tierLabel = tradeMode === 'buy' ? getRecTier(kwhNum) : 'Minted to Buyer';
  const displayedFeedback = localFeedback || tradeFeedback;

  const handleModeSwitch = useCallback(
    (mode) => {
      setTradeMode(mode);
      if (mode === 'sell') {
        setSelectedListingId(null);
        setSourceLabel('EnergyToken.sol · Balance');
        setHintMaxKwh(enrgBalance.toFixed(1));
        setKwhValue('50.00');
      } else {
        setSourceLabel('Marketplace.sol · #104');
        setHintMaxKwh('64.5');
        setKwhValue('25.00');
      }
    },
    [enrgBalance]
  );

  const handleOrderbookClick = (row) => {
    setTradeMode(row.side);
    setCurrentRate(row.price);
    setSelectedListingId(row.listingId ?? null);
    setKwhValue(row.kwh.toFixed(2));
    setHintMaxKwh(row.kwh.toFixed(1));
    setSourceLabel(row.name);
  };

  const handleListingAction = (row) => {
    if (row.type === 'bid' && row.listingId === null && account && onOpenAuctions) {
      onOpenAuctions();
      return;
    }
    setTradeMode('buy');
    setCurrentRate(row.price);
    setSelectedListingId(row.listingId ?? null);
    setKwhValue(row.kwh.toFixed(2));
    setHintMaxKwh(row.kwh.toFixed(1));
    setSourceLabel(row.shortTitle);
    setLocalFeedback(
      `${row.type === 'bid' ? 'Loaded auction ' : 'Loaded listing '}${row.shortTitle} into Instant Exchange.`
    );
    onSelectFeedback?.('');
  };

  const handleConfirmTrade = async () => {
    const kwhInt = Math.max(1, Math.floor(kwhNum));

    // If connected to a real signer and a real listingId (or listing mode), execute on-chain
    if (signer && account && (tradeMode === 'sell' || selectedListingId !== null)) {
      setSubmitting(true);
      try {
        const marketplace = new ethers.Contract(addresses.Marketplace, MarketplaceABI.abi, signer);
        if (tradeMode === 'buy' && selectedListingId !== null) {
          const priceWei = ethers.parseEther(currentRate.toFixed(8));
          const totalWei = priceWei * ethers.toBigInt(kwhInt);
          const tx = await marketplace.buyEnergy(selectedListingId, kwhInt, { value: totalWei });
          await tx.wait();
          setSuccessSummary(`Bought ${kwhInt} ENRG for ${(kwhInt * currentRate).toFixed(4)} ETH`);
          setSuccessContract(`Marketplace.sol · ${getRecTier(kwhInt).split(' · ')[0]} REC Minted`);
          setLocalFeedback(`Settled on-chain: Bought ${kwhInt} ENRG + REC NFT.`);
        } else {
          const token = new ethers.Contract(addresses.EnergyToken, EnergyTokenABI.abi, signer);
          const tokenAmount = ethers.parseUnits(kwhInt.toString(), 18);
          const approveTx = await token.approve(addresses.Marketplace, tokenAmount);
          await approveTx.wait();
          const priceWei = ethers.parseEther(currentRate.toFixed(8));
          const listTx = await marketplace.listEnergy(kwhInt, priceWei);
          await listTx.wait();
          setSuccessSummary(`Listed ${kwhInt} ENRG at ${currentRate.toFixed(5)} ETH/kWh`);
          setSuccessContract('Marketplace.sol · Listing Active');
          setLocalFeedback(`Listed ${kwhInt} ENRG on Marketplace.sol.`);
        }
        onContractSuccess?.();
        fetchOnChainBook();
        setModalStep('success');
      } catch (err) {
        setLocalFeedback(err?.reason || err?.message || 'Transaction cancelled or failed.');
        setModalOpen(false);
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Interactive preview mode when wallet isn't connected or using sample listings
    if (tradeMode === 'buy') {
      onPortfolioChange?.({
        ethDelta: -totalEth,
        enrgDelta: kwhNum,
        recDelta: 1,
      });
      setSuccessSummary(`Bought ${kwhNum.toFixed(2)} ENRG for ${totalEth.toFixed(4)} ETH`);
      setSuccessContract(`Marketplace.sol · ${getRecTier(kwhNum).split(' · ')[0]} REC Minted`);
      setLocalFeedback(`Settled: Bought ${kwhNum.toFixed(2)} ENRG (${totalEth.toFixed(4)} ETH) + REC NFT.`);
    } else {
      onPortfolioChange?.({
        ethDelta: totalEth,
        enrgDelta: -kwhNum,
        recDelta: 0,
      });
      setSuccessSummary(`Listed ${kwhNum.toFixed(2)} ENRG at ${currentRate.toFixed(5)} ETH/kWh`);
      setSuccessContract('Marketplace.sol · Listing Active');
      setLocalFeedback(`Listed ${kwhNum.toFixed(2)} ENRG on Marketplace.sol.`);
    }
    onSelectFeedback?.('');
    setModalStep('success');
  };

  const filteredRows = marketRows.filter((row) =>
    row.searchText.toLowerCase().includes(poolQuery.toLowerCase())
  );

  return (
    <>
      {/* Main 3-Zone Architectural Grid */}
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-dark-outline-variant bg-dark-surface text-dark-on-surface">
        {/* LEFT ZONE (3 cols): Your Solar Balance & Live P2P Order Book */}
        <section className="zone-left-enter lg:col-span-3 flex flex-col divide-y divide-dark-outline-variant bg-dark-surface">
          {/* Your Solar Balance (EnergyToken.sol) */}
          <div className="scene-3d p-gutter-lg flex flex-col gap-gutter-md">
            <h2 className="font-headline text-title-lg text-dark-on-surface">Your Solar Balance</h2>

            <article className="card-3d bg-dark-surface-container-low border border-dark-outline-variant rounded p-gutter-md flex flex-col gap-gutter-md hover:border-dark-primary/60 hover:bg-dark-surface-container">
              <header className="flex items-center justify-between gap-gutter-sm">
                <h3 className="font-headline text-title-lg text-dark-on-surface">EnergyToken.sol</h3>
                <span className="bg-dark-secondary-container text-dark-on-secondary-container font-mono text-mono-sm px-gutter-sm py-gutter-xs rounded-full whitespace-nowrap shrink-0">
                  1 ENRG = 1 kWh
                </span>
              </header>

              <div className="grid grid-cols-2 gap-gutter-sm border-t border-dark-outline-variant pt-gutter-md">
                <div className="flex flex-col">
                  <span className="font-label text-label-sm text-dark-on-surface-variant uppercase">
                    ENRG Balance
                  </span>
                  <span className="font-mono text-mono-lg text-dark-primary tabular-nums">
                    {enrgBalance.toFixed(0)} kWh
                  </span>
                </div>
                <div className="flex flex-col">
                  <span className="font-label text-label-sm text-dark-on-surface-variant uppercase">
                    Total Generated
                  </span>
                  <span className="font-mono text-mono-lg text-dark-secondary tabular-nums">
                    {totalGenerated.toLocaleString('en-US', { maximumFractionDigits: 0 })} kWh
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-dark-outline-variant pt-gutter-sm">
                <span className="font-body text-body-sm text-dark-on-surface-variant">
                  Connected Wallet
                </span>
                <span className="font-mono text-mono-sm text-dark-on-surface tabular-nums">
                  {shortAddress || '0x71C...9A2'}
                </span>
              </div>
            </article>
          </div>

          {/* Live P2P Order Book (Marketplace.sol) */}
          <div className="p-gutter-lg flex flex-col gap-gutter-md flex-1">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-title-lg text-dark-on-surface">P2P Order Book</h2>
              <span className="inline-flex items-center gap-gutter-xs font-mono text-mono-sm text-dark-secondary">
                <span className="w-1.5 h-1.5 rounded-full bg-dark-secondary anim-corona" aria-hidden="true" />
                ON-CHAIN
              </span>
            </div>

            <div className="scene-3d w-full border border-dark-outline-variant rounded bg-dark-surface-container-low overflow-hidden">
              <div className="grid grid-cols-3 bg-dark-surface-container border-b border-dark-outline-variant px-gutter-sm py-gutter-xs gap-gutter-xs">
                <span className="font-label text-label-sm text-dark-on-surface-variant uppercase truncate">
                  Price (ETH)
                </span>
                <span className="font-label text-label-sm text-dark-on-surface-variant uppercase text-right truncate">
                  Size (ENRG)
                </span>
                <span className="font-label text-label-sm text-dark-on-surface-variant uppercase text-right truncate">
                  Total (ETH)
                </span>
              </div>

              {/* Asks */}
              <div className="divide-y divide-dark-outline-variant">
                {asks.map((row) => {
                  const widthPct = Math.min(95, Math.max(18, Math.round((row.kwh / 90) * 100)));
                  return (
                    <button
                      key={row.id}
                      type="button"
                      onClick={() => handleOrderbookClick(row)}
                      className="orderbook-row row-3d relative w-full grid grid-cols-3 px-gutter-sm py-gutter-xs text-left hover:bg-dark-surface-container-high"
                    >
                      <span
                        className="absolute inset-y-0 right-0 bg-dark-primary-container/25 pointer-events-none"
                        style={{ width: `${widthPct}%` }}
                      />
                      <span className="relative font-mono text-mono-sm text-dark-primary tabular-nums">
                        {row.price.toFixed(5)}
                      </span>
                      <span className="relative font-mono text-mono-sm text-dark-on-surface text-right tabular-nums">
                        {row.kwh.toFixed(1)}
                      </span>
                      <span className="relative font-mono text-mono-sm text-dark-on-surface-variant text-right tabular-nums">
                        {(row.kwh * row.price).toFixed(4)}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Spread */}
              <div className="bg-dark-surface-container border-y border-dark-outline-variant px-gutter-sm py-gutter-xs flex items-center justify-between">
                <span className="font-label text-label-sm text-dark-on-surface-variant uppercase">
                  Spread
                </span>
                <span className="font-mono text-mono-sm text-dark-on-surface tabular-nums">
                  0.00003 ETH (3.8%)
                </span>
              </div>

              {/* Bids */}
              <div className="divide-y divide-dark-outline-variant">
                {bids.map((row) => {
                  const widthPct = Math.min(95, Math.max(18, Math.round((row.kwh / 90) * 100)));
                  return (
                    <button
                      key={row.id}
                      type="button"
                      onClick={() => handleOrderbookClick(row)}
                      className="orderbook-row row-3d relative w-full grid grid-cols-3 px-gutter-sm py-gutter-xs text-left hover:bg-dark-surface-container-high"
                    >
                      <span
                        className="absolute inset-y-0 right-0 bg-dark-secondary-container/35 pointer-events-none"
                        style={{ width: `${widthPct}%` }}
                      />
                      <span className="relative font-mono text-mono-sm text-dark-secondary tabular-nums">
                        {row.price.toFixed(5)}
                      </span>
                      <span className="relative font-mono text-mono-sm text-dark-on-surface text-right tabular-nums">
                        {row.kwh.toFixed(1)}
                      </span>
                      <span className="relative font-mono text-mono-sm text-dark-on-surface-variant text-right tabular-nums">
                        {(row.kwh * row.price).toFixed(4)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* CENTER ZONE (6 cols): Heliocentric Solar-System Flow & Live P2P Listings & Auctions */}
        <section className="lg:col-span-6 flex flex-col divide-y divide-dark-outline-variant bg-dark-surface">
          {/* Solar-System Observatory Canvas */}
          <div className="p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-gutter-md">
              <h1 className="font-headline text-headline-md text-dark-on-surface">
                Heliocentric Orbit
              </h1>
              <span className="bg-dark-surface-container-low border border-dark-outline-variant rounded px-gutter-sm py-gutter-xs font-mono text-mono-sm text-dark-on-surface-variant">
                4 ON-CHAIN CONTRACTS
              </span>
            </div>

            <div className="anim-panel-enter space-observatory-bg border border-dark-outline-variant rounded p-gutter-md flex flex-col gap-gutter-md">
              <div className="grid grid-cols-1 md:grid-cols-12 items-center gap-gutter-md">
                <div className="sun-shrink-enter md:col-span-7">
                  <SunObservatory3D
                    pins={pins}
                    selectedPinId={selectedPin.id}
                    onPinSelect={(pin) => setSelectedPinId(pin.id)}
                    animateFromHome={animateFromHome}
                    onEnterComplete={onEnterComplete}
                    enableZoom
                    enablePan
                    className="relative w-full h-[260px]"
                    ariaLabel="Interactive 3D Sun Solar Observatory"
                  />
                </div>

                <div className="zone-bottom-enter scene-3d md:col-span-5">
                  <div className="card-3d bg-dark-surface-container-low/90 border border-dark-outline-variant rounded p-gutter-md flex flex-col gap-gutter-sm hover:border-dark-primary/60">
                    <span className="font-label text-label-sm text-dark-primary uppercase">
                      Contract Telemetry
                    </span>
                    <h3 className="font-headline text-title-lg text-dark-on-surface">
                      {selectedPin.title}
                    </h3>
                    <p className="font-mono text-mono-md text-dark-secondary tabular-nums">
                      {selectedPin.stat}
                    </p>
                    <p className="font-body text-body-sm text-dark-on-surface-variant text-pretty">
                      {selectedPin.desc}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Live P2P Listings & Auctions (Marketplace.sol & EnergyAuction.sol) */}
          <div className="zone-bottom-enter p-gutter-lg flex flex-col gap-gutter-md flex-1">
            <div className="flex flex-wrap items-end justify-between gap-gutter-md">
              <div>
                <h2 className="font-headline text-title-lg text-dark-on-surface">
                  Live P2P Listings &amp; Auctions
                </h2>
              </div>

              <label className="flex flex-col gap-gutter-xs w-full sm:w-64">
                <span className="sr-only font-label text-label-sm">
                  Filter Listings and Auctions
                </span>
                <div className="relative flex items-center">
                  <span className="material-symbols-outlined text-title-md text-dark-on-surface-variant absolute left-3 pointer-events-none" aria-hidden="true">
                    search
                  </span>
                  <input
                    type="search"
                    value={poolQuery}
                    onChange={(e) => setPoolQuery(e.target.value)}
                    placeholder="Filter listing, auction, seller..."
                    className="w-full bg-dark-surface-container-low text-dark-on-surface placeholder:text-dark-on-surface-variant border border-dark-outline-variant rounded pl-10 pr-gutter-md py-gutter-xs font-body text-body-sm focus:border-dark-primary focus:ring-1 focus:ring-dark-primary focus:outline-none"
                  />
                </div>
              </label>
            </div>

            <div className="scene-3d w-full border border-dark-outline-variant rounded bg-dark-surface-container-low overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-dark-surface-container border-b border-dark-outline-variant">
                  <tr>
                    <th scope="col" className="px-gutter-md py-gutter-sm font-label text-label-sm text-dark-on-surface-variant uppercase">
                      Listing / Auction
                    </th>
                    <th scope="col" className="px-gutter-md py-gutter-sm font-label text-label-sm text-dark-on-surface-variant uppercase text-right">
                      Amount (ENRG)
                    </th>
                    <th scope="col" className="px-gutter-md py-gutter-sm font-label text-label-sm text-dark-primary uppercase text-right">
                      Price / Top Bid
                    </th>
                    <th scope="col" className="px-gutter-md py-gutter-sm font-label text-label-sm text-dark-on-surface-variant uppercase text-right">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-dark-outline-variant">
                  {filteredRows.map((row) => (
                    <tr key={row.id} className="pool-row row-3d hover:bg-dark-surface-container-high">
                      <td className="px-gutter-md py-gutter-sm">
                        <div className="font-body text-body-md text-dark-on-surface">{row.title}</div>
                        <div className="font-body text-body-sm text-dark-on-surface-variant">{row.subtitle}</div>
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-md text-dark-on-surface text-right tabular-nums">
                        {row.amountLabel}
                      </td>
                      <td
                        className={`px-gutter-md py-gutter-sm font-mono text-mono-md text-right tabular-nums ${
                          row.type === 'bid' ? 'text-dark-primary' : 'text-dark-secondary'
                        }`}
                      >
                        {row.priceLabel}
                      </td>
                      <td className="px-gutter-md py-gutter-sm text-right">
                        <button
                          type="button"
                          onClick={() => handleListingAction(row)}
                          className="btn-3d px-gutter-sm py-gutter-xs rounded bg-dark-surface-container text-dark-on-surface border border-dark-outline-variant font-label text-label-sm hover:border-dark-primary"
                        >
                          {row.actionLabel}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* RIGHT ZONE (3 cols): Instant ENRG Exchange & Wallet Portfolio */}
        <aside className="zone-right-enter lg:col-span-3 p-gutter-lg flex flex-col gap-gutter-lg bg-dark-surface-container-lowest">
          <div className="scene-3d flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-title-lg text-dark-on-surface">Instant Exchange</h2>
            </div>

            <div role="tablist" aria-label="Trade direction" className="grid grid-cols-2 border border-dark-outline-variant rounded bg-dark-surface-container p-gutter-xs gap-gutter-xs">
              <button
                role="tab"
                type="button"
                aria-selected={tradeMode === 'buy'}
                onClick={() => handleModeSwitch('buy')}
                className={`py-gutter-sm px-gutter-sm rounded-sm font-label text-label-sm transition-colors duration-state-change ${
                  tradeMode === 'buy'
                    ? 'bg-dark-surface-container-high text-dark-primary border border-dark-outline-variant'
                    : 'text-dark-on-surface-variant hover:text-dark-on-surface'
                }`}
              >
                Buy ENRG
              </button>
              <button
                role="tab"
                type="button"
                aria-selected={tradeMode === 'sell'}
                onClick={() => handleModeSwitch('sell')}
                className={`py-gutter-sm px-gutter-sm rounded-sm font-label text-label-sm transition-colors duration-state-change ${
                  tradeMode === 'sell'
                    ? 'bg-dark-surface-container-high text-dark-primary border border-dark-outline-variant'
                    : 'text-dark-on-surface-variant hover:text-dark-on-surface'
                }`}
              >
                List ENRG
              </button>
            </div>

            {/* Trade Ticket Card */}
            <div className="card-3d bg-dark-surface-container-low border border-dark-outline-variant rounded p-gutter-md flex flex-col gap-gutter-md hover:border-dark-primary/50">
              <div className="flex items-center justify-between gap-gutter-sm">
                <span className="font-body text-body-sm text-dark-on-surface-variant truncate">
                  {sourceLabel}
                </span>
                <span className="font-mono text-mono-sm text-dark-secondary tabular-nums whitespace-nowrap shrink-0">
                  {currentRate.toFixed(5)} ETH/kWh
                </span>
              </div>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-dark-on-surface">
                  Energy Amount (ENRG · 1 kWh)
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={kwhValue}
                  onChange={(e) => setKwhValue(e.target.value)}
                  placeholder="25.00"
                  className="w-full bg-dark-surface-container-lowest text-dark-on-surface placeholder:text-dark-on-surface-variant border border-dark-outline-variant rounded px-gutter-md py-gutter-sm font-mono text-mono-lg tabular-nums focus:border-dark-primary focus:ring-1 focus:ring-dark-primary focus:outline-none"
                />
                <span className="font-body text-body-sm text-dark-on-surface-variant">
                  {tradeMode === 'sell'
                    ? `Your ENRG balance: ${enrgBalance.toFixed(1)} ENRG`
                    : `Available in listing: ${hintMaxKwh} ENRG`}
                </span>
              </label>

              <div className="grid grid-cols-4 gap-gutter-xs">
                {[10, 25, 50, 100].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setKwhValue(preset.toFixed(2))}
                    className="btn-3d py-gutter-xs rounded border border-dark-outline-variant bg-dark-surface-container font-mono text-mono-sm text-dark-on-surface hover:border-dark-primary tabular-nums"
                  >
                    {preset}
                  </button>
                ))}
              </div>

              <div className="border-t border-dark-outline-variant pt-gutter-md flex flex-col gap-gutter-sm">
                <div className="flex items-center justify-between gap-gutter-sm">
                  <span className="font-body text-body-sm text-dark-on-surface-variant">
                    Settlement Total
                  </span>
                  <span className="font-mono text-mono-md text-dark-on-surface tabular-nums whitespace-nowrap">
                    {totalEth.toFixed(4)} ETH
                  </span>
                </div>
                <div className="flex items-center justify-between gap-gutter-sm">
                  <span className="font-body text-body-sm text-dark-on-surface-variant">
                    REC NFT Tier
                  </span>
                  <span className="font-mono text-mono-sm text-dark-secondary tabular-nums whitespace-nowrap">
                    {tierLabel}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setModalStep('review');
                  setModalOpen(true);
                }}
                className="btn-3d w-full inline-flex items-center justify-center gap-gutter-sm bg-dark-primary text-dark-on-primary px-gutter-lg py-gutter-sm rounded border border-dark-primary font-label text-label-lg hover:bg-corona-amber focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dark-primary active:opacity-90"
              >
                {tradeMode === 'buy'
                  ? `Buy ${kwhNum.toFixed(0)} ENRG`
                  : `List ${kwhNum.toFixed(0)} ENRG`}
              </button>

              {displayedFeedback && (
                <p
                  className="font-body text-body-sm bg-dark-secondary-container text-dark-on-secondary-container p-gutter-sm rounded"
                  role="status"
                >
                  {displayedFeedback}
                </p>
              )}
            </div>
          </div>

          {/* Wallet Balance & Asset Portfolio */}
          <div className="scene-3d flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between gap-gutter-sm">
              <h2 className="font-headline text-title-lg text-dark-on-surface">Wallet Portfolio</h2>
              <span className="font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
                {shortAddress || '0x71C...9A2'}
              </span>
            </div>

            <div className="card-3d bg-dark-surface-container-low border border-dark-outline-variant rounded p-gutter-md flex flex-col gap-gutter-sm hover:border-dark-secondary/50">
              <div className="flex items-baseline justify-between gap-gutter-sm">
                <span className="font-label text-label-sm text-dark-on-surface-variant uppercase truncate">
                  ETH Balance
                </span>
                <span className="font-mono text-mono-lg text-dark-on-surface tabular-nums whitespace-nowrap shrink-0">
                  {ethBalance.toFixed(4)} ETH
                </span>
              </div>

              <div className="border-t border-dark-outline-variant pt-gutter-sm flex flex-col gap-gutter-sm">
                <div className="flex items-center justify-between gap-gutter-sm">
                  <div className="flex flex-col">
                    <span className="font-body text-body-md text-dark-on-surface">ENRG</span>
                    <span className="font-body text-body-sm text-dark-on-surface-variant">
                      1 kWh per token
                    </span>
                  </div>
                  <span className="font-mono text-mono-md text-dark-primary tabular-nums whitespace-nowrap shrink-0">
                    {enrgBalance.toFixed(2)} ENRG
                  </span>
                </div>

                <div className="flex items-center justify-between gap-gutter-sm">
                  <div className="flex flex-col min-w-0">
                    <span className="font-body text-body-md text-dark-on-surface">REC NFTs</span>
                    <span className="font-body text-body-sm text-dark-on-surface-variant truncate">
                      ERC-721 Certificates
                    </span>
                  </div>
                  <span className="font-mono text-mono-sm text-dark-secondary tabular-nums whitespace-nowrap shrink-0">
                    {recCount} Minted · Gold
                  </span>
                </div>
              </div>
            </div>
          </div>
        </aside>
      </main>

      {/* Energy Trade Execution Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="trade-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-dark-surface-container-lowest/80 backdrop-blur-sm p-gutter-md"
        >
          <div className="w-full max-w-md bg-dark-surface-container-low border border-dark-outline-variant rounded p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between border-b border-dark-outline-variant pb-gutter-sm">
              <div className="flex items-center gap-gutter-sm">
                <span className="material-symbols-outlined text-title-lg text-dark-primary" aria-hidden="true">
                  bolt
                </span>
                <h2 id="trade-modal-title" className="font-headline text-title-lg text-dark-on-surface">
                  Confirm On-Chain Order
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close trade modal"
                onClick={() => setModalOpen(false)}
                className="p-gutter-xs rounded text-dark-on-surface-variant hover:text-dark-on-surface hover:bg-dark-surface-container transition-colors duration-state-change"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            {modalStep === 'review' ? (
              <div className="flex flex-col gap-gutter-md">
                <div className="bg-dark-surface-container border border-dark-outline-variant rounded p-gutter-md flex flex-col gap-gutter-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-body text-body-sm text-dark-on-surface-variant">Contract Call</span>
                    <span className="font-label text-label-sm text-dark-primary uppercase">
                      {tradeMode === 'buy' ? 'buyEnergy()' : 'listEnergy()'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-body text-body-sm text-dark-on-surface-variant">Listing / Source</span>
                    <span className="font-body text-body-sm text-dark-on-surface">{sourceLabel}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-body text-body-sm text-dark-on-surface-variant">Energy Amount</span>
                    <span className="font-mono text-mono-md text-dark-on-surface tabular-nums">
                      {kwhNum.toFixed(2)} ENRG
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-body text-body-sm text-dark-on-surface-variant">Listing Rate</span>
                    <span className="font-mono text-mono-sm text-dark-on-surface tabular-nums">
                      {currentRate.toFixed(5)} ETH/kWh
                    </span>
                  </div>
                  <div className="border-t border-dark-outline-variant pt-gutter-sm mt-gutter-xs flex items-center justify-between">
                    <span className="font-body text-body-sm text-dark-on-surface">Settlement Total</span>
                    <span className="font-mono text-mono-lg text-dark-on-surface tabular-nums">
                      {totalEth.toFixed(4)} ETH
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-body text-body-sm text-dark-on-surface-variant">REC NFT Tier</span>
                    <span className="font-mono text-mono-sm text-dark-secondary tabular-nums">
                      {tierLabel}
                    </span>
                  </div>
                </div>

                <p className="font-body text-body-sm text-dark-on-surface-variant">
                  Settled on-chain via Marketplace.sol with EnergyCertificate.sol ERC-721 minting.
                </p>

                <div className="grid grid-cols-2 gap-gutter-sm">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setModalOpen(false)}
                    className="btn-3d inline-flex items-center justify-center bg-dark-surface-container text-dark-on-surface border border-dark-outline-variant px-gutter-md py-gutter-sm rounded font-label text-label-lg hover:border-dark-primary"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleConfirmTrade}
                    className="btn-3d inline-flex items-center justify-center bg-dark-primary text-dark-on-primary border border-dark-primary px-gutter-md py-gutter-sm rounded font-label text-label-lg hover:bg-corona-amber disabled:opacity-60"
                  >
                    {submitting ? 'Signing...' : 'Confirm & Sign'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-gutter-md">
                <div className="bg-dark-secondary-container text-dark-on-secondary-container border border-dark-outline-variant rounded p-gutter-md flex items-center gap-gutter-sm">
                  <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                    check_circle
                  </span>
                  <div className="flex flex-col gap-gutter-xs">
                    <span className="font-body text-body-md">{successSummary}</span>
                    <span className="font-mono text-mono-sm tabular-nums">{successContract}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="btn-3d w-full inline-flex items-center justify-center bg-dark-primary text-dark-on-primary border border-dark-primary px-gutter-md py-gutter-sm rounded font-label text-label-lg hover:bg-corona-amber"
                >
                  Done
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
