import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import {
  CoreError,
  MAINNET_TRADE_POLICY,
  calculateMainnetBuyExecPrice,
  calculateMainnetBuyStockOut,
  calculateMainnetSellExecPrice,
  calculateMainnetSellUsdcOut,
  calculateMainnetSolvency,
  normalizeFeedPriceToUsdc,
} from "../src/index.js";

interface GoldenVector {
  readonly name: string;
  readonly side: "buy" | "sell";
  readonly feedAnswer: string;
  readonly feedDecimals: number;
  readonly stockDecimals: number;
  readonly spreadBps: number;
  readonly amountIn: string;
  readonly expectedRefPriceUsdc: string;
  readonly expectedExecPriceUsdc: string;
  readonly expectedAmountOut: string;
}

const goldenFile = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "../fixtures/mainnet-vault-golden.json"), "utf8"),
) as { readonly vectors: readonly GoldenVector[] };

describe("mainnet vault math", () => {
  it.each(goldenFile.vectors)("matches golden vector $name", (v) => {
    const isBuy = v.side === "buy";
    const refPrice = normalizeFeedPriceToUsdc(BigInt(v.feedAnswer), v.feedDecimals, isBuy);
    expect(refPrice.toString()).toBe(v.expectedRefPriceUsdc);

    const execPrice = isBuy
      ? calculateMainnetBuyExecPrice(refPrice, v.spreadBps)
      : calculateMainnetSellExecPrice(refPrice, v.spreadBps);
    expect(execPrice.toString()).toBe(v.expectedExecPriceUsdc);

    const out = isBuy
      ? calculateMainnetBuyStockOut(BigInt(v.amountIn), refPrice, v.stockDecimals, v.spreadBps)
      : calculateMainnetSellUsdcOut(BigInt(v.amountIn), refPrice, v.stockDecimals, v.spreadBps);
    expect(out.toString()).toBe(v.expectedAmountOut);
  });

  it("never profits on an immediate round-trip", () => {
    const usdcIn = 1_000_000_000n;
    const refPrice = 230_000_000n;
    const stockOut = calculateMainnetBuyStockOut(usdcIn, refPrice, 18, 50);
    const usdcBack = calculateMainnetSellUsdcOut(stockOut, refPrice, 18, 50);
    expect(usdcBack).toBeLessThan(usdcIn);
  });

  it("computes conservative solvency with ceiling rounding", () => {
    const result = calculateMainnetSolvency(
      100_000_000_000n, // $100,000
      [{ supply: 100n * 10n ** 18n, priceUsdc: 230_000_000n, stockDecimals: 18 }], // $23,000
      15_000, // 150%
    );
    expect(result.liabilities).toBe(23_000_000_000n);
    expect(result.requiredReserve).toBe(34_500_000_000n);
    expect(result.solvent).toBe(true);
    expect(result.excess).toBe(65_500_000_000n);
  });

  it("marks undercollateralized vault as insolvent with zero excess", () => {
    const result = calculateMainnetSolvency(
      30_000_000_000n,
      [{ supply: 100n * 10n ** 18n, priceUsdc: 230_000_000n, stockDecimals: 18 }],
      15_000,
    );
    expect(result.solvent).toBe(false);
    expect(result.excess).toBe(0n);
  });

  it("rejects out-of-range spread, decimals, and collateral ratio", () => {
    expect(() => calculateMainnetBuyExecPrice(230_000_000n, 501)).toThrow(CoreError);
    expect(() => normalizeFeedPriceToUsdc(0n, 8, true)).toThrow(CoreError);
    expect(() => calculateMainnetSolvency(100n, [], 9_999)).toThrow(CoreError);
  });

  it("defines strict MAINNET_TRADE_POLICY defaults", () => {
    expect(MAINNET_TRADE_POLICY.minTradeUsdc).toBe(10_000_000n);
    expect(MAINNET_TRADE_POLICY.maxTradeUsdc).toBe(1_000_000_000n);
    expect(MAINNET_TRADE_POLICY.dailyLimitUsdc).toBe(5_000_000_000n);
    expect(MAINNET_TRADE_POLICY.allowedAssets).toContain("kAAPL");
  });
});
