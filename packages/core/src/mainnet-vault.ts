import { CoreError } from "./errors.js";
import type { TradePolicyConfig } from "./policy.js";

/**
 * Base Mainnet reserve-backed vault math and trading policy.
 *
 * Every rounding direction mirrors `KyroxMainnetVault.sol` exactly:
 * - Feed normalisation rounds UP on buys and liabilities, DOWN on sells.
 * - Execution price rounds UP on buys (`ceil(ref * (BPS + spread) / BPS)`),
 *   DOWN on sells (`floor(ref * (BPS - spread) / BPS)`).
 * - Output amounts always floor (`floor`).
 * - Liability and required-reserve calculations always ceil (`ceil`).
 */
export const MAINNET_VAULT_BPS = 10_000n;
export const MAINNET_USDC_DECIMALS = 6;
export const MAINNET_MAX_SPREAD_BPS = 500;
export const MAINNET_MIN_COLLATERAL_RATIO_BPS = 10_000;
export const MAINNET_MAX_COLLATERAL_RATIO_BPS = 50_000;

export const MAINNET_SYNTHETIC_SYMBOLS = [
  "kAAPL",
  "kNVDA",
  "kMSFT",
  "kGOOGL",
  "kAMZN",
  "kTSLA",
  "kMETA",
] as const;

export type MainnetSyntheticSymbol = (typeof MAINNET_SYNTHETIC_SYMBOLS)[number];

/**
 * Stricter default policy for Base Mainnet real-USDC trading.
 * Must be selected explicitly; never falls back to or from `TESTNET_TRADE_POLICY`.
 */
export const MAINNET_TRADE_POLICY: TradePolicyConfig = {
  minTradeUsdc: 10_000_000n, // $10 USDC
  maxTradeUsdc: 1_000_000_000n, // $1,000 USDC
  dailyLimitUsdc: 5_000_000_000n, // $5,000 USDC
  allowedAssets: MAINNET_SYNTHETIC_SYMBOLS,
};

function pow10(exp: number): bigint {
  return 10n ** BigInt(exp);
}

function mulDivFloor(a: bigint, b: bigint, denom: bigint): bigint {
  return (a * b) / denom;
}

function mulDivCeil(a: bigint, b: bigint, denom: bigint): bigint {
  const num = a * b;
  return num === 0n ? 0n : (num + denom - 1n) / denom;
}

function assertSpreadBps(spreadBps: number): void {
  if (!Number.isInteger(spreadBps) || spreadBps < 0 || spreadBps > MAINNET_MAX_SPREAD_BPS) {
    throw new CoreError(
      "INVALID_SLIPPAGE",
      `spreadBps must be an integer between 0 and ${MAINNET_MAX_SPREAD_BPS}.`,
    );
  }
}

function assertStockDecimals(stockDecimals: number): void {
  if (!Number.isInteger(stockDecimals) || stockDecimals <= 0 || stockDecimals > 18) {
    throw new CoreError("INVALID_DECIMALS", "Mainnet synthetic stock decimals must be 1..18.");
  }
}

/** Normalize a positive Chainlink answer to 6-decimal USDC per whole token. */
export function normalizeFeedPriceToUsdc(
  answer: bigint,
  feedDecimals: number,
  roundUp: boolean,
): bigint {
  if (answer <= 0n) {
    throw new CoreError("INVALID_PRICE", "Feed answer must be positive.");
  }
  if (!Number.isInteger(feedDecimals) || feedDecimals < 0 || feedDecimals > 18) {
    throw new CoreError("INVALID_DECIMALS", "Feed decimals must be 0..18.");
  }
  if (feedDecimals === MAINNET_USDC_DECIMALS) return answer;
  if (feedDecimals > MAINNET_USDC_DECIMALS) {
    const scale = pow10(feedDecimals - MAINNET_USDC_DECIMALS);
    return roundUp ? mulDivCeil(answer, 1n, scale) : mulDivFloor(answer, 1n, scale);
  }
  return answer * pow10(MAINNET_USDC_DECIMALS - feedDecimals);
}

export function calculateMainnetBuyExecPrice(refPriceUsdc: bigint, spreadBps: number): bigint {
  if (refPriceUsdc <= 0n) throw new CoreError("INVALID_PRICE", "Reference price must be positive.");
  assertSpreadBps(spreadBps);
  return mulDivCeil(refPriceUsdc, MAINNET_VAULT_BPS + BigInt(spreadBps), MAINNET_VAULT_BPS);
}

export function calculateMainnetSellExecPrice(refPriceUsdc: bigint, spreadBps: number): bigint {
  if (refPriceUsdc <= 0n) throw new CoreError("INVALID_PRICE", "Reference price must be positive.");
  assertSpreadBps(spreadBps);
  return mulDivFloor(refPriceUsdc, MAINNET_VAULT_BPS - BigInt(spreadBps), MAINNET_VAULT_BPS);
}

export function calculateMainnetBuyStockOut(
  usdcIn: bigint,
  refPriceUsdc: bigint,
  stockDecimals: number,
  spreadBps: number,
): bigint {
  if (usdcIn <= 0n) throw new CoreError("INVALID_AMOUNT", "usdcIn must be positive.");
  assertStockDecimals(stockDecimals);
  const execPrice = calculateMainnetBuyExecPrice(refPriceUsdc, spreadBps);
  return mulDivFloor(usdcIn, pow10(stockDecimals), execPrice);
}

export function calculateMainnetSellUsdcOut(
  stockIn: bigint,
  refPriceUsdc: bigint,
  stockDecimals: number,
  spreadBps: number,
): bigint {
  if (stockIn <= 0n) throw new CoreError("INVALID_AMOUNT", "stockIn must be positive.");
  assertStockDecimals(stockDecimals);
  const execPrice = calculateMainnetSellExecPrice(refPriceUsdc, spreadBps);
  return mulDivFloor(stockIn, execPrice, pow10(stockDecimals));
}

export interface MainnetLiabilityInput {
  readonly supply: bigint;
  readonly priceUsdc: bigint;
  readonly stockDecimals: number;
}

export interface MainnetSolvencyResult {
  readonly reserve: bigint;
  readonly liabilities: bigint;
  readonly requiredReserve: bigint;
  readonly excess: bigint;
  readonly solvent: boolean;
}

export function calculateMainnetSolvency(
  reserveUsdc: bigint,
  assets: readonly MainnetLiabilityInput[],
  collateralRatioBps: number,
): MainnetSolvencyResult {
  if (reserveUsdc < 0n) throw new CoreError("INVALID_AMOUNT", "reserveUsdc cannot be negative.");
  if (
    !Number.isInteger(collateralRatioBps) ||
    collateralRatioBps < MAINNET_MIN_COLLATERAL_RATIO_BPS ||
    collateralRatioBps > MAINNET_MAX_COLLATERAL_RATIO_BPS
  ) {
    throw new CoreError(
      "INVALID_AMOUNT",
      `collateralRatioBps must be between ${MAINNET_MIN_COLLATERAL_RATIO_BPS} and ${MAINNET_MAX_COLLATERAL_RATIO_BPS}.`,
    );
  }
  let liabilities = 0n;
  for (const asset of assets) {
    if (asset.supply < 0n) throw new CoreError("INVALID_AMOUNT", "supply cannot be negative.");
    if (asset.supply === 0n) continue;
    if (asset.priceUsdc <= 0n) {
      throw new CoreError("INVALID_PRICE", "Liability price must be positive.");
    }
    assertStockDecimals(asset.stockDecimals);
    liabilities += mulDivCeil(asset.supply, asset.priceUsdc, pow10(asset.stockDecimals));
  }
  const requiredReserve = mulDivCeil(liabilities, BigInt(collateralRatioBps), MAINNET_VAULT_BPS);
  const solvent = reserveUsdc >= requiredReserve;
  const excess = solvent ? reserveUsdc - requiredReserve : 0n;
  return { reserve: reserveUsdc, liabilities, requiredReserve, excess, solvent };
}
