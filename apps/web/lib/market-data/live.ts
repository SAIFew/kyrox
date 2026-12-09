import type { ChartPoint, ChartRange, MarketAsset, MarketDetail, MarketSnapshot } from "../market-types.js";
import { DEMO_ASSETS, demoAsset } from "../demo/market.js";

/**
 * Server-side live market data.
 *
 * Yahoo Finance's public chart endpoint is used as the upstream market-data
 * source. Responses are cached in-process for a short interval and the API
 * routes surface unavailable data honestly instead of falling back to a
 * deterministic curve.
 */

const TICKERS: Readonly<Record<string, string>> = {
  tAAPL: "AAPL",
  tNVDA: "NVDA",
  tMSFT: "MSFT",
  tGOOGL: "GOOGL",
  tAMZN: "AMZN",
  tTSLA: "TSLA",
  tMETA: "META",
};

const QUOTE_TTL_SECONDS = 20;

const HISTORY_CONFIG: Readonly<
  Record<ChartRange, { range: string; interval: string; ttlSeconds: number }>
> = {
  "1D": { range: "1d", interval: "5m", ttlSeconds: 60 },
  "1W": { range: "5d", interval: "30m", ttlSeconds: 300 },
  "1M": { range: "1mo", interval: "60m", ttlSeconds: 900 },
  "3M": { range: "3mo", interval: "1d", ttlSeconds: 3_600 },
};

interface YahooMeta {
  readonly currency?: string;
  readonly regularMarketPrice?: number;
  readonly chartPreviousClose?: number;
  readonly previousClose?: number;
  readonly regularMarketDayHigh?: number;
  readonly regularMarketDayLow?: number;
  readonly regularMarketVolume?: number;
  readonly regularMarketTime?: number;
}

interface YahooChartResult {
  readonly meta?: YahooMeta;
  readonly timestamp?: readonly number[];
  readonly indicators?: {
    readonly quote?: readonly [
      {
        readonly close?: readonly (number | null)[];
      },
    ];
  };
}

interface YahooChartResponse {
  readonly chart?: {
    readonly result?: readonly YahooChartResult[];
    readonly error?: unknown;
  };
}

export interface LiveQuote {
  readonly symbol: string;
  readonly price: number;
  readonly previousClose: number;
  readonly high24h: number | null;
  readonly low24h: number | null;
  readonly volume24h: number | null;
  readonly marketTime: number;
}

export interface LiveBundle {
  readonly quote: LiveQuote;
  readonly dayHistory: readonly ChartPoint[];
}

const bundleCache = new Map<string, { at: number; value: LiveBundle | null }>();
const historyCache = new Map<string, { at: number; value: readonly ChartPoint[] }>();

function nowSeconds(): number {
  return Math.floor(Date.now() / 1_000);
}

function isFinitePositive(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

async function yahooChart(ticker: string, range: string, interval: string) {
  const url =
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}` +
    `?range=${encodeURIComponent(range)}&interval=${encodeURIComponent(interval)}` +
    "&includePrePost=false&events=div%2Csplits";
  const response = await fetch(url, {
    cache: "no-store",
    headers: {
      Accept: "application/json",
      "User-Agent": "Mozilla/5.0",
    },
    signal: AbortSignal.timeout(6_000),
  });
  if (!response.ok) return null;
  return (await response.json()) as YahooChartResponse;
}

function pointsFrom(result: YahooChartResult | undefined): ChartPoint[] {
  const timestamps = result?.timestamp ?? [];
  const closes = result?.indicators?.quote?.[0]?.close ?? [];
  const points: ChartPoint[] = [];
  for (let index = 0; index < timestamps.length; index += 1) {
    const timestamp = timestamps[index];
    const close = closes[index];
    if (timestamp === undefined || close === null || close === undefined) continue;
    if (!Number.isFinite(timestamp) || timestamp <= 0) continue;
    if (!Number.isFinite(close) || close <= 0) continue;
    points.push({ t: timestamp, p: close });
  }
  return points;
}

function quoteFrom(
  symbol: string,
  result: YahooChartResult | undefined,
  points: readonly ChartPoint[],
): LiveQuote | null {
  const meta = result?.meta;
  if (meta === undefined) return null;
  const lastPoint = points[points.length - 1];
  const price = isFinitePositive(meta.regularMarketPrice)
    ? meta.regularMarketPrice
    : (lastPoint?.p ?? null);
  if (price === null) return null;
  const previousClose =
    meta.chartPreviousClose ??
    meta.previousClose ??
    points[0]?.p ??
    price;
  const marketTime = meta.regularMarketTime ?? lastPoint?.t ?? nowSeconds();
  const high = isFinitePositive(meta.regularMarketDayHigh)
    ? meta.regularMarketDayHigh
    : Math.max(...points.map((point) => point.p), price);
  const low = isFinitePositive(meta.regularMarketDayLow)
    ? meta.regularMarketDayLow
    : Math.min(...points.map((point) => point.p), price);
  const volume = isFinitePositive(meta.regularMarketVolume) ? meta.regularMarketVolume : null;

  return {
    symbol,
    price,
    previousClose: previousClose > 0 ? previousClose : price,
    high24h: Number.isFinite(high) ? high : null,
    low24h: Number.isFinite(low) ? low : null,
    volume24h: volume,
    marketTime,
  };
}

export async function getLiveBundle(symbol: string): Promise<LiveBundle | null> {
  const ticker = TICKERS[symbol];
  if (ticker === undefined) return null;
  const now = nowSeconds();
  const cached = bundleCache.get(symbol);
  if (cached !== undefined && now - cached.at < QUOTE_TTL_SECONDS) return cached.value;

  try {
    const payload = await yahooChart(ticker, "1d", "5m");
    const result = payload?.chart?.result?.[0];
    const points = pointsFrom(result);
    const quote = quoteFrom(symbol, result, points);
    if (quote === null) {
      bundleCache.set(symbol, { at: now, value: null });
      return null;
    }
    const value: LiveBundle = { quote, dayHistory: points };
    bundleCache.set(symbol, { at: now, value });
    return value;
  } catch {
    bundleCache.set(symbol, { at: now, value: null });
    return null;
  }
}

export async function getLiveHistory(symbol: string, range: ChartRange) {
  const ticker = TICKERS[symbol];
  if (ticker === undefined) return [];
  if (range === "1D") {
    const bundle = await getLiveBundle(symbol);
    return bundle?.dayHistory ?? [];
  }

  const key = `${symbol}:${range}`;
  const now = nowSeconds();
  const cached = historyCache.get(key);
  const config = HISTORY_CONFIG[range];
  if (cached !== undefined && now - cached.at < config.ttlSeconds) return cached.value;

  try {
    const payload = await yahooChart(ticker, config.range, config.interval);
    const points = pointsFrom(payload?.chart?.result?.[0]);
    historyCache.set(key, { at: now, value: points });
    return points;
  } catch {
    return cached?.value ?? [];
  }
}

function snapshotFrom(symbol: string, bundle: LiveBundle | null): MarketSnapshot {
  if (bundle === null) {
    return {
      symbol,
      priceUsdc: null,
      change24hPct: null,
      high24hUsdc: null,
      low24hUsdc: null,
      volume24hUsdc: null,
      sourceUpdatedAt: null,
      observedAt: nowSeconds(),
      fresh: false,
      simulated: false,
    };
  }
  const { quote } = bundle;
  const change =
    quote.previousClose > 0
      ? Number((((quote.price - quote.previousClose) / quote.previousClose) * 100).toFixed(2))
      : null;
  return {
    symbol,
    priceUsdc: quote.price.toFixed(6),
    change24hPct: change,
    high24hUsdc: quote.high24h === null ? null : quote.high24h.toFixed(2),
    low24hUsdc: quote.low24h === null ? null : quote.low24h.toFixed(2),
    volume24hUsdc:
      quote.volume24h === null ? null : (quote.volume24h * quote.price).toFixed(2),
    sourceUpdatedAt: quote.marketTime > 0 ? quote.marketTime : null,
    observedAt: nowSeconds(),
    fresh: true,
    simulated: false,
  };
}

export async function getLiveSnapshot(symbol: string): Promise<MarketSnapshot> {
  const bundle = await getLiveBundle(symbol);
  return snapshotFrom(symbol, bundle);
}

export async function liveMarketList() {
  const bundles = await Promise.all(
    DEMO_ASSETS.map(async (asset) => ({ asset, bundle: await getLiveBundle(asset.symbol) })),
  );
  return bundles.map(({ asset, bundle }) => {
    const sparkline =
      bundle?.dayHistory
        .filter((_point, index) => index % 8 === 0)
        .map((point) => point.p) ?? [];
    return {
      asset,
      snapshot: snapshotFrom(asset.symbol, bundle),
      sparkline,
    };
  });
}

export async function liveDetail(
  symbol: string,
  range: ChartRange,
): Promise<MarketDetail | null> {
  const asset: MarketAsset | null = demoAsset(symbol);
  if (asset === null) return null;
  const bundle = await getLiveBundle(symbol);
  if (bundle === null) return null;
  const history = await getLiveHistory(symbol, range);
  const snapshot = snapshotFrom(symbol, bundle);
  const prices = history.map((point) => point.p);
  const first = history[0];
  const last = history[history.length - 1];
  const high = prices.length > 0 ? Math.max(...prices) : null;
  const low = prices.length > 0 ? Math.min(...prices) : null;
  const change =
    first === undefined || last === undefined || first.p === 0
      ? snapshot.change24hPct
      : Number((((last.p - first.p) / first.p) * 100).toFixed(2));

  return {
    ...snapshot,
    asset,
    history,
    range,
    highRangeUsdc: high === null ? snapshot.high24hUsdc : high.toFixed(2),
    lowRangeUsdc: low === null ? snapshot.low24hUsdc : low.toFixed(2),
    changeRangePct: change,
  };
}

export async function liveQuotesFor(
  symbols: readonly string[],
): Promise<Record<string, LiveQuote>> {
  const entries = await Promise.all(
    symbols.map(async (symbol) => {
      const bundle = await getLiveBundle(symbol);
      return [symbol, bundle?.quote ?? null] as const;
    }),
  );
  return Object.fromEntries(
    entries.filter((entry): entry is readonly [string, LiveQuote] => entry[1] !== null),
  );
}
