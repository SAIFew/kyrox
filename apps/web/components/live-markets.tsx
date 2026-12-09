"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import type { EnvironmentInfo, MarketAsset, MarketSnapshot } from "../lib/market-types";
import { formatCompact, formatPct, formatPrice, pctTone, timeAgo, toNumber } from "../lib/format";
import { api } from "../lib/api";
import {
  assetDisplayName,
  environmentShortLabel,
  priceSourceLabel,
  settlementDisplayName,
} from "../lib/presentation";
import { useAccount } from "./account-provider";
import { Sparkline } from "./charts";
import { CompanyLogo } from "./company-logo";
import { ArrowUpRight, SearchIcon } from "./icons";

export interface MarketRow {
  asset: MarketAsset;
  snapshot: MarketSnapshot;
  sparkline: number[];
}

interface MarketsResponse {
  environment: EnvironmentInfo;
  asOf: number;
  markets: MarketRow[];
}

export function useMarkets() {
  const [data, setData] = useState<MarketsResponse | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const payload = await api<MarketsResponse>("/api/markets");
        if (active) {
          setData(payload);
          setError("");
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Market data is unavailable.");
      }
    };
    void load();
    const timer = setInterval(() => void load(), 20_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  return { data, error };
}

export function AssetMark({ asset, size = 38 }: { asset: MarketAsset; size?: number }) {
  return (
    <CompanyLogo
      symbol={asset.symbol}
      size={size}
      fallbackLetter={asset.underlying.slice(0, 1)}
      accent={asset.accent}
      decorative
    />
  );
}

type SortKey = "symbol" | "price" | "change" | "volume";

export function MarketsExplorer() {
  const { data, error } = useMarkets();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("volume");

  const rows = useMemo(() => {
    const list = [...(data?.markets ?? [])];
    const filtered = list.filter((row) => {
      const needle = query.trim().toLowerCase();
      if (needle.length === 0) return true;
      return (
        row.asset.symbol.toLowerCase().includes(needle) ||
        row.asset.name.toLowerCase().includes(needle) ||
        row.asset.underlying.toLowerCase().includes(needle)
      );
    });
    filtered.sort((a, b) => {
      switch (sort) {
        case "symbol":
          return a.asset.symbol.localeCompare(b.asset.symbol);
        case "price":
          return (
            (toNumber(b.snapshot.priceUsdc) ?? -Infinity) -
            (toNumber(a.snapshot.priceUsdc) ?? -Infinity)
          );
        case "change":
          return (
            (toNumber(b.snapshot.change24hPct) ?? -Infinity) -
            (toNumber(a.snapshot.change24hPct) ?? -Infinity)
          );
        default:
          return (
            (toNumber(b.snapshot.volume24hUsdc) ?? -Infinity) -
            (toNumber(a.snapshot.volume24hUsdc) ?? -Infinity)
          );
      }
    });
    return filtered;
  }, [data, query, sort]);

  return (
    <div className="explorer">
      <div className="explorer-toolbar">
        <label className="search-field">
          <SearchIcon size={16} />
          <input
            type="search"
            name="market-search"
            autoComplete="off"
            placeholder="Search markets"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Search markets"
          />
        </label>
        <div className="segmented segmented-small" role="group" aria-label="Sort markets">
          {(
            [
              ["volume", "Volume"],
              ["change", "24h"],
              ["price", "Price"],
              ["symbol", "A–Z"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={sort === key}
              className={sort === key ? "is-active" : ""}
              onClick={() => setSort(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {error.length > 0 && (
        <div className="callout callout-danger" role="alert" aria-live="assertive">
          {error}
        </div>
      )}

      <div className="market-table-wrap">
        <table className="market-table">
          <thead>
            <tr>
              <th>Market</th>
              <th className="align-right">Reference price</th>
              <th className="align-right">24h</th>
              <th className="hide-sm">24h trend</th>
              <th className="hide-sm align-right">24h volume</th>
              <th className="hide-sm">Last observation</th>
              <th className="hide-sm align-right">Open</th>
            </tr>
          </thead>
          <tbody>
            {data === null &&
              [0, 1, 2].map((index) => (
                <tr key={index} className="skeleton-row">
                  <td>
                    <span className="skeleton skeleton-line" />
                  </td>
                  <td colSpan={6}>
                    <span className="skeleton skeleton-line" />
                  </td>
                </tr>
              ))}
            {rows.map((row) => (
              <tr key={row.asset.symbol}>
                <td>
                  <Link className="market-cell" href={`/markets/${row.asset.symbol}`}>
                    <AssetMark asset={row.asset} size={28} />
                    <span>
                      <strong>{assetDisplayName(row.asset.symbol)}</strong>
                      <small>
                        {row.asset.underlying} · {row.asset.sector}
                      </small>
                      <span className="market-source-mobile">
                        {row.snapshot.fresh
                          ? `Source ${timeAgo(row.snapshot.sourceUpdatedAt)}`
                          : "stale"}
                      </span>
                    </span>
                  </Link>
                </td>
                <td className="align-right">
                  <div className="table-price">
                    <strong>{formatPrice(row.snapshot.priceUsdc)}</strong>
                    <small>{settlementDisplayName()}</small>
                  </div>
                </td>
                <td
                  className={`align-right change ${pctTone(toNumber(row.snapshot.change24hPct))}`}
                >
                  {formatPct(toNumber(row.snapshot.change24hPct))}
                </td>
                <td className="hide-sm">
                  <span className="market-row-spark">
                    <Sparkline
                      points={row.sparkline}
                      tone={pctTone(toNumber(row.snapshot.change24hPct))}
                      width={90}
                      height={26}
                    />
                  </span>
                </td>
                <td className="hide-sm align-right mono">
                  {formatCompact(row.snapshot.volume24hUsdc)} {settlementDisplayName()}
                </td>
                <td className="hide-sm">
                  <span className={`freshness ${row.snapshot.fresh ? "is-fresh" : "is-stale"}`}>
                    <span className="dot" />
                    {row.snapshot.fresh && toNumber(row.snapshot.sourceUpdatedAt) !== null
                      ? timeAgo(row.snapshot.sourceUpdatedAt)
                      : "stale · unavailable"}
                  </span>
                </td>
                <td className="align-right">
                  <Link className="row-action" href={`/markets/${row.asset.symbol}`}>
                    Trade <ArrowUpRight size={14} />
                  </Link>
                </td>
              </tr>
            ))}
            {data !== null && rows.length === 0 && (
              <tr>
                <td colSpan={7}>
                  <p className="empty-cell">No markets match “{query}”.</p>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="explorer-foot">
        <span className={`env-chip ${data?.environment.simulated ? "is-simulated" : "is-live"}`}>
          <span className="env-dot" />
          {environmentShortLabel(data?.environment)}
        </span>
        <span className="muted small">{priceSourceLabel(data?.environment)}</span>
        <span className="muted small">
          {data === null ? "Loading…" : `Updated ${timeAgo(data.asOf)} · prices refresh every 20s`}
        </span>
      </div>
    </div>
  );
}

export function HomeMarketWorkspace() {
  const { data, error } = useMarkets();
  const { session, openAuth, environment } = useAccount();
  const [selectedSymbol, setSelectedSymbol] = useState("tAAPL");
  const markets = data?.markets ?? [];
  const selected =
    markets.find((market) => market.asset.symbol === selectedSymbol) ?? markets[0] ?? null;
  const tone = pctTone(toNumber(selected?.snapshot.change24hPct));
  const observedAt = toNumber(selected?.snapshot.observedAt) ?? data?.asOf ?? null;
  const rangeStart = observedAt === null ? undefined : observedAt - 86_400;
  const rangeEnd = observedAt ?? undefined;

  return (
    <section className="home-workspace" aria-label="Market workspace">
      <div className="workspace-grid">
        <div className="workspace-instruments">
          <div className="workspace-instruments-head">
            <span>Markets</span>
            <span className="workspace-count">
              {data === null ? "—" : `${markets.length} instruments`}
            </span>
          </div>
          {error.length > 0 ? (
            <p className="workspace-error">{error}</p>
          ) : markets.length === 0 ? (
            Array.from({ length: 5 }, (_, index) => (
              <div className="workspace-instrument" key={index}>
                <span className="skeleton skeleton-line" />
                <span className="skeleton skeleton-line short" />
              </div>
            ))
          ) : (
            markets.map((market) => {
              const rowTone = pctTone(toNumber(market.snapshot.change24hPct));
              const isActive = market.asset.symbol === selected?.asset.symbol;
              return (
                <button
                  type="button"
                  className={`workspace-instrument ${isActive ? "is-active" : ""}`}
                  key={market.asset.symbol}
                  onClick={() => setSelectedSymbol(market.asset.symbol)}
                  aria-pressed={isActive}
                  style={{ ["--asset-accent" as string]: market.asset.accent }}
                >
                  <span className="workspace-instrument-identity">
                    <AssetMark asset={market.asset} size={28} />
                    <span className="workspace-instrument-copy">
                      <span className="workspace-instrument-name">
                        {assetDisplayName(market.asset.symbol)}
                      </span>
                      <span className="workspace-instrument-symbol">
                        {market.asset.underlying}
                        <span className="workspace-sector"> · {market.asset.sector}</span>
                      </span>
                    </span>
                  </span>
                  <span className="workspace-instrument-values">
                    <span className="workspace-instrument-price">
                      {formatPrice(market.snapshot.priceUsdc)}
                    </span>
                    <span className={`workspace-instrument-change change ${rowTone}`}>
                      {formatPct(toNumber(market.snapshot.change24hPct))}
                    </span>
                  </span>
                </button>
              );
            })
          )}
          <div className="workspace-instruments-foot">
            <span className={`freshness ${selected?.snapshot.fresh ? "is-fresh" : "is-stale"}`}>
              <span className="dot" />
              {selected?.snapshot.fresh ? "reference fresh" : "reference stale"}
            </span>
            <span>{data === null ? "loading" : `updated ${timeAgo(data.asOf)}`}</span>
          </div>
        </div>

        <div className="workspace-main">
          {error.length > 0 ? (
            <div className="workspace-error">
              <strong>Market data is unavailable.</strong>
              <p>Open the markets page to retry the reference feed.</p>
              <Link className="text-link" href="/markets">
                Open markets
              </Link>
            </div>
          ) : selected === null ? (
            <div className="detail-skeleton">
              <span className="skeleton skeleton-line short" />
              <span className="skeleton skeleton-line hero" />
              <span className="skeleton skeleton-block" />
            </div>
          ) : (
            <div className="workspace-main-inner" key={selected.asset.symbol}>
              <div className="workspace-main-head">
                <div className="workspace-main-title">
                  <AssetMark asset={selected.asset} size={40} />
                  <div>
                    <strong>{assetDisplayName(selected.asset.symbol)}</strong>
                    <span>
                      {selected.asset.underlying} · {selected.asset.sector}
                    </span>
                  </div>
                </div>
                <div className="workspace-main-badges">
                  <span
                    className={`freshness ${selected.snapshot.fresh ? "is-fresh" : "is-stale"}`}
                  >
                    <span className="dot" />
                    {selected.snapshot.fresh
                      ? `source ${timeAgo(selected.snapshot.sourceUpdatedAt)}`
                      : "stale source"}
                  </span>
                </div>
              </div>
              <div className="workspace-price">
                <span className="workspace-price-label">Reference price</span>
                <strong>{formatPrice(selected.snapshot.priceUsdc)}</strong>
                <span>{settlementDisplayName()}</span>
                <span className={`change-pill ${tone}`}>
                  {formatPct(toNumber(selected.snapshot.change24hPct))}
                  <small>24h</small>
                </span>
              </div>
              <div className="workspace-chart-head">
                <span>24-hour reference history</span>
                <span className="workspace-chart-hint">Hover or focus the chart to inspect</span>
              </div>
              <div className="workspace-chart">
                <Sparkline
                  points={selected.sparkline}
                  tone={tone}
                  width={760}
                  height={214}
                  interactive
                  fluid
                  startTime={rangeStart}
                  endTime={rangeEnd}
                  label="24-hour reference price history"
                />
              </div>
              <div className="workspace-meta">
                <div>
                  <span>24h high</span>
                  <strong>{formatPrice(selected.snapshot.high24hUsdc)}</strong>
                </div>
                <div>
                  <span>24h low</span>
                  <strong>{formatPrice(selected.snapshot.low24hUsdc)}</strong>
                </div>
                <div>
                  <span>24h volume</span>
                  <strong>
                    {formatCompact(selected.snapshot.volume24hUsdc)} {settlementDisplayName()}
                  </strong>
                </div>
                <div>
                  <span>Observation</span>
                  <strong>
                    {selected.snapshot.fresh
                      ? timeAgo(selected.snapshot.sourceUpdatedAt)
                      : "stale / unavailable"}
                  </strong>
                </div>
              </div>
            </div>
          )}
        </div>

        <aside className="workspace-quote">
          <div className="workspace-quote-head">
            <span>Quote ticket</span>
            <span className="sim-badge">30s validity</span>
          </div>
          <div className="workspace-quote-market">
            {selected === null ? (
              <span className="skeleton skeleton-line" />
            ) : (
              <>
                <AssetMark asset={selected.asset} size={32} />
                <div>
                  <strong>{assetDisplayName(selected.asset.symbol)}</strong>
                  <span>
                    {selected.asset.underlying} · {formatPrice(selected.snapshot.priceUsdc)}{" "}
                    {settlementDisplayName()}
                  </span>
                </div>
              </>
            )}
          </div>
          <p>
            A quote is prepared from the published reference price, checked against policy and
            expires after 30 seconds. KYROX never signs for you.
          </p>
          <div className="workspace-quote-state">
            <div className="workspace-quote-row">
              <span>Side</span>
              <strong>Buy or sell</strong>
            </div>
            <div className="workspace-quote-row">
              <span>Order limits</span>
              <strong>1 – 1,000 {settlementDisplayName()}</strong>
            </div>
            <div className="workspace-quote-row">
              <span>Daily limit</span>
              <strong>5,000 {settlementDisplayName()}</strong>
            </div>
            <div className="workspace-quote-row">
              <span>Environment</span>
              <strong>{environmentShortLabel(environment)}</strong>
            </div>
          </div>
          <div className="workspace-quote-foot">
            {session === null ? (
              <button className="button button-primary wide" onClick={openAuth}>
                Sign in to prepare an order
              </button>
            ) : (
              <Link
                className="button button-primary wide"
                href={selected === null ? "/markets" : `/markets/${selected.asset.symbol}`}
              >
                Open trade ticket
              </Link>
            )}
            {selected !== null && (
              <Link className="button button-ghost wide" href={`/markets/${selected.asset.symbol}`}>
                Inspect market
              </Link>
            )}
            <small>
              Quotes use reference prices. Simulation only; no real shares or funds. Not investment
              advice.
            </small>
          </div>
        </aside>
      </div>
    </section>
  );
}
