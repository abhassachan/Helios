import { useState, useMemo } from 'react';
import SunObservatory3D from './SunObservatory3D';

export default function HeliosLanding({
  account,
  shortAddress,
  stats,
  onConnectWallet,
  onLaunchExchange,
  onBrowseAuctions,
}) {
  const pins = useMemo(
    () => [
      {
        id: 'enrg',
        label: 'ENRG · 1 Token = 1 kWh',
        lat: 20,
        lon: 24,
        dotColorClass: 'bg-dark-secondary',
        title: 'EnergyToken (ENRG)',
        stat: '1 ENRG = 1 kWh · EIP-712 Metered',
      },
      {
        id: 'marketplace',
        label: 'Marketplace · 0.0008 ETH',
        lat: -12,
        lon: -36,
        dotColorClass: 'bg-corona-amber',
        title: 'Marketplace.sol',
        stat: '0.0008 ETH/kWh · P2P Listings',
      },
      {
        id: 'auctions',
        label: 'Auctions · REC NFTs',
        lat: -26,
        lon: 46,
        dotColorClass: 'bg-solar-gold',
        title: 'EnergyAuction & REC NFT',
        stat: '24h ETH Bids · ERC-721 Proof',
      },
    ],
    []
  );

  const [selectedPin, setSelectedPin] = useState(pins[1]);

  const totalEnergyDisplay = stats?.totalEnergy > 0
    ? `${stats.totalEnergy.toLocaleString('en-US')} ENRG`
    : '14,820 ENRG';
  const totalVolumeDisplay = Number(stats?.totalVolume) > 0
    ? `${stats.totalVolume} ETH`
    : '11.85 ETH';
  const activeListingsDisplay = stats?.activeListings > 0
    ? String(stats.activeListings)
    : '18';

  return (
    <div className="min-h-screen flex flex-col max-w-[1440px] mx-auto border-x border-dark-outline-variant bg-dark-surface text-dark-on-surface font-body">
      {/* Top Site Navigation */}
      <header className="relative z-20 border-b border-dark-outline-variant bg-dark-surface-container-lowest/90 backdrop-blur-md px-gutter-lg py-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
        <a href="#top" className="flex items-center gap-gutter-sm">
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
        </a>

        <div className="flex items-center gap-gutter-sm">
          <button
            type="button"
            onClick={account ? onLaunchExchange : onConnectWallet}
            className="btn-3d hidden sm:inline-flex items-center justify-center gap-gutter-sm bg-dark-surface-container text-dark-on-surface px-gutter-md py-gutter-sm rounded border border-dark-outline-variant font-label text-label-lg hover:bg-dark-surface-container-high focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dark-primary"
          >
            {account ? shortAddress : 'Connect Wallet'}
          </button>

          <button
            type="button"
            onClick={onLaunchExchange}
            className="btn-3d inline-flex items-center justify-center gap-gutter-sm bg-dark-primary text-dark-on-primary px-gutter-lg py-gutter-sm rounded border border-dark-primary font-label text-label-lg hover:bg-corona-amber focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dark-primary"
          >
            Launch Exchange
          </button>
        </div>
      </header>

      {/* Main Stage: Full-Bleed Revolving 3D Sun Background with Glassmorphic UI Built Around It */}
      <main
        id="top"
        className="relative flex-1 flex flex-col justify-between overflow-hidden space-observatory-bg min-h-[760px]"
      >
        <SunObservatory3D
          pins={pins}
          selectedPinId={selectedPin.id}
          onPinSelect={setSelectedPin}
          offsetOnDesktop
          showVignette
          className="absolute inset-0 z-0"
          ariaLabel="Interactive Revolving 3D Sun Background"
        />

        {/* Foreground Layer: Minimal UI Built Around the Revolving Sun */}
        <div className="relative z-10 pointer-events-none flex-1 flex flex-col justify-between gap-gutter-xl px-gutter-lg py-gutter-lg">
          {/* Top Observatory Status Strip */}
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div className="glass-hud pointer-events-auto border border-dark-outline-variant rounded px-gutter-md py-gutter-xs inline-flex items-center gap-gutter-sm">
              <span className="font-label text-label-sm text-dark-on-surface uppercase">
                Helios Orbital Grid
              </span>
              <span className="font-mono text-mono-sm text-dark-on-surface-variant">
                · Drag to orbit
              </span>
            </div>

            <div className="glass-hud pointer-events-auto border border-dark-outline-variant rounded px-gutter-md py-gutter-xs inline-flex items-center gap-gutter-xs font-mono text-mono-sm text-corona-amber tabular-nums">
              <span className="w-1.5 h-1.5 rounded-full bg-corona-amber anim-corona" aria-hidden="true" />
              ETH · ENRG ON-CHAIN
            </div>
          </div>

          {/* Left-Anchored Minimal Hero Card */}
          <div className="my-auto max-w-lg pointer-events-auto glass-hud border border-dark-outline-variant rounded p-gutter-xl flex flex-col gap-gutter-lg">
            <h1 className="font-headline text-display-lg text-dark-on-surface text-balance">
              Trade sunlight on the open grid.
            </h1>

            <p className="font-body text-body-md text-dark-on-surface-variant text-pretty">
              Peer-to-peer ENRG (kWh) listings, timed ETH auctions, and on-chain REC certificates.
            </p>

            <div className="flex flex-wrap items-center gap-gutter-md">
              <button
                type="button"
                onClick={onLaunchExchange}
                className="btn-3d inline-flex items-center justify-center gap-gutter-sm bg-dark-primary text-dark-on-primary px-gutter-lg py-gutter-sm rounded border border-dark-primary font-label text-label-lg hover:bg-corona-amber focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dark-primary"
              >
                Start Trading
              </button>

              <button
                type="button"
                onClick={onBrowseAuctions}
                className="btn-3d inline-flex items-center justify-center gap-gutter-sm bg-dark-surface-container text-dark-on-surface px-gutter-lg py-gutter-sm rounded border border-dark-outline-variant font-label text-label-lg hover:bg-dark-surface-container-high focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dark-primary"
              >
                Browse Auctions
              </button>
            </div>
          </div>

          {/* Bottom Glassmorphic On-Chain Protocol Dock */}
          <div className="pointer-events-auto glass-hud border border-dark-outline-variant rounded px-gutter-lg py-gutter-md grid grid-cols-2 lg:grid-cols-4 gap-gutter-lg items-center">
            <div className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-dark-on-surface-variant uppercase">
                Total kWh Traded
              </span>
              <span className="font-mono text-mono-lg text-dark-on-surface tabular-nums">
                {totalEnergyDisplay}
              </span>
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-dark-on-surface-variant uppercase">
                Total ETH Volume
              </span>
              <span className="font-mono text-mono-lg text-dark-primary tabular-nums">
                {totalVolumeDisplay}
              </span>
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-dark-on-surface-variant uppercase">
                Active Listings
              </span>
              <span className="font-mono text-mono-lg text-dark-secondary tabular-nums">
                {activeListingsDisplay}
              </span>
            </div>

            <div className="flex flex-col gap-gutter-xs lg:border-l lg:border-dark-outline-variant lg:pl-gutter-lg">
              <span className="font-body text-body-sm text-dark-on-surface font-medium">
                {selectedPin.title}
              </span>
              <span className="font-mono text-mono-sm text-dark-secondary tabular-nums">
                {selectedPin.stat}
              </span>
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="relative z-20 border-t border-dark-outline-variant bg-dark-surface-container-lowest/95 px-gutter-lg py-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex items-center gap-gutter-sm">
          <span className="font-headline text-title-md text-dark-on-surface">
            Helios
          </span>
          <span className="font-mono text-mono-sm text-dark-on-surface-variant">
            · Decentralized Solar Exchange
          </span>
        </div>
        <div className="flex items-center gap-gutter-lg">
          <button
            type="button"
            onClick={onLaunchExchange}
            className="font-body text-body-sm text-dark-primary hover:underline bg-transparent border-0 cursor-pointer p-0"
          >
            Open Exchange
          </button>
        </div>
      </footer>
    </div>
  );
}
