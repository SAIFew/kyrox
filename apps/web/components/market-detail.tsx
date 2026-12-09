"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import type { ChartRange, EnvironmentInfo, MarketDetail } from "../lib/market-types";
import { api } from "../lib/api";
import {
  assetDisplayName,
  contractsLabel,
  environmentDisclosure,
  priceSourceLabel,
  settlementDisplayName,
} from "../lib/presentation";
import {
  formatCompact,
  formatPct,
  formatPrice,
  formatTokenAmount,
  formatUtc,
  pctDirectionLabel,
  pctTone,
  rangeLabel,
  timeAgo,
  toNumber,
} from "../lib/format";
import { useAccount } from "./account-provider";
import { PriceChart } from "./charts";
import { CompanyLogo } from "./company-logo";
import { AssetMark } from "./live-markets";
import { MarketHoursBadge } from "./market-hours-badge";
import { TradePanel } from "./trade-panel";
import { ArrowUpRight, ChevronDown, LayersIcon, ShieldIcon } from "./icons";

const RANGES: ChartRange[] = ["1D", "1W", "1M", "3M"];

export function MarketDetailView({ symbol }: { symbol: string }) {
  const [range, setRange] = useState<ChartRange>("1W");
  const [market, setMarket] = useState<MarketDetail | null>(null);
  const [marketEnvironment, setMarketEnvironment] = useState<EnvironmentInfo | null>(null);
  const [error, setError] = useState("");
  const { portfolio, session, environment: sessionEnvironment } = useAccount();
  const environment = marketEnvironment ?? sessionEnvironment;

  useEffect(() => {
    let active = true;
    setMarket(null);
    const load = async () => {
      try {
        const payload = await api<{ market: MarketDetail; environment?: EnvironmentInfo }>(
          `/api/markets/${encodeURIComponent(symbol)}?range=${range}`,
        );
        if (active) {
          setMarket(payload.market);
          setMarketEnvironment(payload.environment ?? null);
          setError("");
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Market is unavailable.");
      }
    };
    void load();
    const timer = setInterval(() => void load(), 30_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [symbol, range]);

  if (error.length > 0) {
    return (
      <div className="page-width page-stack">
        <div className="callout callout-danger" role="alert" aria-live="assertive">
          {error}
        </div>
        <Link className="text-link" href="/markets">
          ← Back to markets
        </Link>
      </div>
    );
  }

  if (market === null) {
    return (
      <div className="page-width page-stack">
        <div className="detail-skeleton">
          <span className="skeleton skeleton-line short" />
          <span className="skeleton skeleton-line hero" />
          <span className="skeleton skeleton-block" />
        </div>
      </div>
    );
  }

  const asset = market.asset;
  const position = portfolio?.positions.find((entry) => entry.symbol === symbol) ?? null;
  const change24h = toNumber(market.change24hPct);
  const rangeChange = toNumber(market.changeRangePct);
  const tone = pctTone(rangeChange);
  const price = toNumber(market.priceUsdc);
  const available = market.fresh && price !== null;
  const rangeLow = toNumber(market.lowRangeUsdc);
  const rangeHigh = toNumber(market.highRangeUsdc);
  const rangePosition =
    price === null || rangeLow === null || rangeHigh === null || rangeHigh <= rangeLow
      ? null
      : Math.min(100, Math.max(0, ((price - rangeLow) / (rangeHigh - rangeLow)) * 100));

  return (
    <div className="page-width page-stack">
      <div className="breadcrumb">
        <Link href="/markets">Markets</Link>
        <ChevronDown size={13} className="breadcrumb-sep" />
        <span>{assetDisplayName(asset.symbol)}</span>
      </div>

      <header className="asset-head">
        <div className="asset-head-main">
          <AssetMark asset={asset} size={48} />
          <div>
            <div className="asset-title">
              <h1>{assetDisplayName(asset.symbol)}</h1>
              <MarketHoursBadge />
            </div>
            <p>
              {asset.underlying} <span className="dot-sep">·</span> {asset.sector}{" "}
              <span className="dot-sep">·</span> {asset.decimals} decimals
            </p>
          </div>
        </div>
        <div className="asset-price">
          <div>
            <span className="price-value">{formatPrice(market.priceUsdc)}</span>
            <span className="price-unit">{settlementDisplayName()}</span>
          </div>
          <span className={`change ${pctTone(change24h)}`}>{formatPct(change24h)} · 24h</span>
        </div>
      </header>

      {!available && (
        <div className="callout callout-warn" role="status">
          {market.fresh
            ? "Reference price unavailable. Trade estimates and quotes are disabled."
            : "Reference price stale. Trade estimates and quotes are disabled until a fresh observation arrives."}
        </div>
      )}

      <div className="detail-grid">
        <div className="detail-main">
          <section className="panel chart-panel">
            <div className="chart-head">
              <div className="chart-heading">
                <h2 className="chart-eyebrow">
                  Reference price · {rangeLabel(range)}
                  <span className="mono"> · UTC</span>
                </h2>
                <div className="chart-readout">
                  <strong>{formatPrice(market.priceUsdc)}</strong>
                  <span>{settlementDisplayName()}</span>
                  <span className={`change-pill ${tone}`}>
                    {formatPct(rangeChange)}
                    <small>{range} range</small>
                  </span>
                </div>
                <p className="muted small">
                  {rangeChange === null
                    ? "Range change unavailable"
                    : `${pctDirectionLabel(rangeChange)} ${formatPct(rangeChange)} over ${rangeLabel(range)}`}
                </p>
              </div>
              <div
                className="segmented segmented-small chart-ranges"
                role="group"
                aria-label="Chart range"
              >
                {RANGES.map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={range === value}
                    className={range === value ? "is-active" : ""}
                    onClick={() => setRange(value)}
                  >
                    {value}
                  </button>
                ))}
              </div>
            </div>
            <PriceChart key={range} points={market.history} tone={tone} height={308} />
            {rangePosition !== null && (
              <div className="range-position" aria-hidden="true">
                <span className="range-position-track">
                  <span className="range-position-marker" style={{ left: `${rangePosition}%` }} />
                </span>
                <span className="range-position-labels">
                  <span>{formatPrice(market.lowRangeUsdc)} low</span>
                  <span>Current in range</span>
                  <span>{formatPrice(market.highRangeUsdc)} high</span>
                </span>
              </div>
            )}
            <div className="chart-stats">
              <div className="chart-stat-primary">
                <span>Range high</span>
                <strong>{formatPrice(market.highRangeUsdc)}</strong>
              </div>
              <div className="chart-stat-primary">
                <span>Range low</span>
                <strong>{formatPrice(market.lowRangeUsdc)}</strong>
              </div>
              <div>
                <span>24h high</span>
                <strong>{formatPrice(market.high24hUsdc)}</strong>
              </div>
              <div>
                <span>24h low</span>
                <strong>{formatPrice(market.low24hUsdc)}</strong>
              </div>
              <div>
                <span>24h volume</span>
                <strong>
                  {formatCompact(market.volume24hUsdc)} {settlementDisplayName()}
                </strong>
              </div>
              <div>
                <span>Observation</span>
                <strong>
                  {available ? timeAgo(market.sourceUpdatedAt) : "stale / unavailable"}
                </strong>
              </div>
            </div>
          </section>
        </div>

        <div className="detail-side">
          <TradePanel asset={asset} snapshot={market} environmentOverride={environment} />
          {session !== null && (
            <section className="panel position-card">
              <div className="panel-head-inline">
                <span className="muted small">Your position</span>
                <span className={`freshness ${available ? "is-fresh" : "is-stale"}`}>
                  <span className="dot" /> {available ? "fresh" : "stale"}
                </span>
              </div>
              <div className="position-amount">
                <CompanyLogo symbol={asset.symbol} size={20} decorative />
                <strong>{position === null ? "0" : formatTokenAmount(position.amount, 6)}</strong>
                <span>{assetDisplayName(asset.symbol)}</span>
              </div>
              <div className="position-value">
                <span>Value</span>
                <strong>
                  {position?.valueUsdc === null || position?.valueUsdc === undefined
                    ? "—"
                    : `${formatPrice(position.valueUsdc)} ${settlementDisplayName()}`}
                </strong>
              </div>
              <div className="position-value">
                <span>24h change</span>
                <strong className={pctTone(position?.change24hPct)}>
                  {position?.change24hUsdc === undefined || position?.change24hUsdc === null
                    ? "—"
                    : `${formatPrice(position.change24hUsdc)} ${settlementDisplayName()} (${formatPct(position.change24hPct)})`}
                </strong>
              </div>
              <div className="position-value">
                <span>
                  {position?.simulated && position.avgCostUsdc != null
                    ? "Avg cost"
                    : "Average cost"}
                </span>
                <strong>
                  {position?.avgCostUsdc === undefined || position.avgCostUsdc === null
                    ? "unavailable"
                    : `${formatPrice(position.avgCostUsdc)} ${settlementDisplayName()}`}
                </strong>
              </div>
              <div className="position-value">
                <span>
                  {position?.simulated && position.unrealizedPnlUsdc != null
                    ? "P&L"
                    : "Average-cost P&L"}
                </span>
                <strong className={pctTone(position?.unrealizedPnlPct)}>
                  {position?.unrealizedPnlUsdc === undefined || position.unrealizedPnlUsdc === null
                    ? "unavailable"
                    : `${formatPrice(position.unrealizedPnlUsdc)} ${settlementDisplayName()} (${formatPct(position.unrealizedPnlPct)})`}
                </strong>
              </div>
            </section>
          )}
          <section className="panel side-note">
            <h3>Settlement rules</h3>
            <ul>
              {environment?.mode === "demo" ? (
                <li>Preview fills update off-chain balances at the reference price.</li>
              ) : (
                <li>Buys mint the stock token at the reference price.</li>
              )}
              {environment?.mode !== "demo" && <li>Sells burn it back for settlement.</li>}
              <li>Policy checks run again at execution.</li>
              {environment?.mode === "demo" && <li>Preview fills never touch a blockchain.</li>}
              {environment?.mode === "local-anvil" && (
                <li>Transactions stay on the local Anvil testnet.</li>
              )}
              {environment?.mode === "base-sepolia" && (
                <li>Settlement is limited to Base Sepolia testnet contracts.</li>
              )}
              {environment?.mode === "base-mainnet" && (
                <li>
                  This Base Mainnet deployment is read-only; no settlement transaction is available.
                </li>
              )}
            </ul>
          </section>
        </div>

        <div className="detail-lower detail-reference">
          <section className="panel prose-panel about-panel">
            <div className="reference-panel-head">
              <div>
                <h2>About {assetDisplayName(asset.symbol)}</h2>
                <p className="muted small">
                  {asset.underlying} · {asset.sector} · {asset.decimals} decimals
                </p>
              </div>
              <div className="pill-row">
                <span className="pill">Fixed reference</span>
                <span className="pill">No AMM</span>
                <span className="pill">Allowlisted</span>
              </div>
            </div>
            <p>{asset.description}</p>
            <p className="reference-disclaimer">
              Equity reference instrument for {asset.underlying}. Not a share certificate; no voting
              rights or real-world redemption.
            </p>
          </section>

          <section className="panel provenance-panel">
            <h2>
              <LayersIcon size={17} /> Provenance
            </h2>
            <dl className="kv-list">
              <div>
                <dt>Source kind</dt>
                <dd>
                  {market.simulated ? "Reference feed · simulated" : priceSourceLabel(environment)}
                </dd>
              </div>
              <div>
                <dt>Source updated</dt>
                <dd>
                  {formatUtc(market.sourceUpdatedAt)} ({timeAgo(market.sourceUpdatedAt)})
                </dd>
              </div>
              <div>
                <dt>Observed at</dt>
                <dd>{formatUtc(market.observedAt)}</dd>
              </div>
              <div>
                <dt>Chain</dt>
                <dd>
                  {environment?.mode === "demo"
                    ? "Off-chain simulation · no settlement chain"
                    : environment === null
                      ? "Checking…"
                      : `${environment.chainName} · ${environment.chainId}`}
                </dd>
              </div>
              <div>
                <dt>Contracts</dt>
                <dd>{contractsLabel(environment)}</dd>
              </div>
            </dl>
            <p className="provenance-foot">
              Source time is preserved separately from observation time. Stale values are never
              re-dated.
            </p>
          </section>

          <section className="panel policy-panel">
            <h2>
              <ShieldIcon size={17} /> Trade policy
            </h2>
            <ul className="check-list">
              <li>1 {settlementDisplayName()} minimum, 1,000 maximum per order</li>
              <li>5,000 {settlementDisplayName()} daily notional across all instruments</li>
              <li>Quotes are valid for 30 seconds and are recomputed at execution</li>
              <li>Price drift beyond tolerance fails closed</li>
              <li>Exact allowance only — no unlimited approvals</li>
            </ul>
            <Link className="text-link" href="/status">
              See full environment status <ArrowUpRight size={14} />
            </Link>
          </section>
          <section className="panel reference-environment">
            <h2>Environment</h2>
            <p>
              {environment?.mode === "demo"
                ? "Simulation. Prices and balances are simulated; fills stay off-chain. No contracts are deployed."
                : environmentDisclosure(environment)}
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
