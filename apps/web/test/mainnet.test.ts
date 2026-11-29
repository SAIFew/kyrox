import { afterEach, describe, expect, it, vi } from "vitest";

import {
  MainnetConfigurationError,
  MainnetReadsDisabledError,
  MainnetWriteBlockedError,
  assembleMainnetBalances,
  assertMainnetWriteConfiguration,
  assertWritesAllowed,
  mainnetReadsEnabled,
  mainnetWritesEnabled,
  rpcCandidates,
} from "../lib/server/mainnet.js";

const ADDRESS = "0x1111111111111111111111111111111111111111" as const;

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("mainnet flags", () => {
  it("defaults both reads and writes to off", () => {
    vi.stubEnv("MAINNET_READS_ENABLED", "");
    vi.stubEnv("MAINNET_WRITES_ENABLED", "");
    expect(mainnetReadsEnabled()).toBe(false);
    expect(mainnetWritesEnabled()).toBe(false);
  });

  it("parses explicit true/false values", () => {
    vi.stubEnv("MAINNET_READS_ENABLED", "true");
    vi.stubEnv("MAINNET_WRITES_ENABLED", "0");
    expect(mainnetReadsEnabled()).toBe(true);
    expect(mainnetWritesEnabled()).toBe(false);
    vi.stubEnv("MAINNET_READS_ENABLED", "no");
    vi.stubEnv("MAINNET_WRITES_ENABLED", "YES");
    expect(mainnetReadsEnabled()).toBe(false);
    expect(mainnetWritesEnabled()).toBe(true);
  });

  it("rejects ambiguous flag values", () => {
    vi.stubEnv("MAINNET_READS_ENABLED", "maybe");
    expect(() => mainnetReadsEnabled()).toThrow(MainnetConfigurationError);
  });

  it("refuses to start a mainnet deployment with writes enabled", () => {
    vi.stubEnv("KYROX_CHAIN_ENV", "base-mainnet");
    vi.stubEnv("MAINNET_WRITES_ENABLED", "true");
    expect(() => assertMainnetWriteConfiguration()).toThrow(/Owner approval/);
  });

  it("refuses a stray mainnet write flag on testnet", () => {
    vi.stubEnv("KYROX_CHAIN_ENV", "base-sepolia");
    vi.stubEnv("MAINNET_WRITES_ENABLED", "true");
    expect(() => assertMainnetWriteConfiguration()).toThrow(/non-mainnet/);
  });

  it("blocks every mutation on mainnet", () => {
    vi.stubEnv("KYROX_CHAIN_ENV", "base-mainnet");
    expect(() => assertWritesAllowed()).toThrow(MainnetWriteBlockedError);
    vi.stubEnv("KYROX_CHAIN_ENV", "base-sepolia");
    expect(() => assertWritesAllowed()).not.toThrow();
  });
});

describe("mainnet RPC candidates", () => {
  it("prefers the configured RPC, then extras, then public fallbacks without duplicates", () => {
    vi.stubEnv("BASE_MAINNET_RPC_URL", "https://dedicated.example/rpc");
    vi.stubEnv("BASE_MAINNET_RPC_FALLBACKS", "https://extra.example, https://mainnet.base.org");
    const candidates = rpcCandidates();
    expect(candidates[0]).toBe("https://dedicated.example/rpc");
    expect(candidates[1]).toBe("https://extra.example");
    expect(candidates.filter((url) => url === "https://mainnet.base.org")).toHaveLength(1);
    expect(candidates).toContain("https://1rpc.io/base");
  });
});

describe("mainnet balance assembly", () => {
  it("shows native ETH and only metadata-verified tokens", () => {
    const result = assembleMainnetBalances({
      address: ADDRESS,
      blockNumber: 1n,
      nativeBalance: 1_500_000_000_000_000_000n,
      tokenReads: {
        USDC: { decimals: 6, raw: 25_000_000n },
        WETH: { decimals: 18, raw: 0n },
        cbBTC: { decimals: 18, raw: 100_000_000n },
        AERO: { decimals: null, raw: null },
      },
      asOf: "2026-11-29T00:00:00.000Z",
      rpcMode: "configured",
    });
    expect(result.chainId).toBe(8_453);
    expect(result.balances.find((balance) => balance.symbol === "ETH")?.formatted).toBe("1.5");
    expect(result.balances.find((balance) => balance.symbol === "USDC")?.formatted).toBe("25");
    expect(result.balances.find((balance) => balance.symbol === "USDC")?.stableUsdValue).toBe("25");
    expect(result.balances.some((balance) => balance.symbol === "cbBTC")).toBe(false);
    expect(result.warnings.join(" ")).toMatch(/cbBTC reports 18 decimals/);
    expect(result.warnings.join(" ")).toMatch(/AERO balance was unavailable/);
    expect(result.balances.find((balance) => balance.symbol === "ETH")?.stableUsdValue).toBeNull();
  });

  it("never invents a value for volatile assets", () => {
    const result = assembleMainnetBalances({
      address: ADDRESS,
      blockNumber: 2n,
      nativeBalance: 0n,
      tokenReads: {
        WETH: { decimals: 18, raw: 10n ** 18n },
      },
      asOf: "2026-11-29T00:00:00.000Z",
      rpcMode: "public-fallback",
    });
    const weth = result.balances.find((balance) => balance.symbol === "WETH");
    expect(weth?.formatted).toBe("1");
    expect(weth?.valuation).toBe("none");
    expect(weth?.stableUsdValue).toBeNull();
  });
});

describe("mainnet reads guard", () => {
  it("refuses to read when the flag is off", async () => {
    vi.stubEnv("MAINNET_READS_ENABLED", "false");
    const { readMainnetBalances } = await import("../lib/server/mainnet.js");
    await expect(readMainnetBalances(ADDRESS)).rejects.toThrow(MainnetReadsDisabledError);
  });

  it("rejects a malformed address before any RPC call", async () => {
    vi.stubEnv("MAINNET_READS_ENABLED", "true");
    const { readMainnetBalances } = await import("../lib/server/mainnet.js");
    await expect(readMainnetBalances("0x1234")).rejects.toThrow(/valid 0x-prefixed/);
  });
});

describe("mainnet route guards", () => {
  const routes = [
    "../app/api/trades/prepare/route.js",
    "../app/api/trades/execute/route.js",
    "../app/api/trades/submitted/route.js",
    "../app/api/trades/basket/route.js",
  ] as const;

  it.each(routes)("returns 403 mainnet_read_only from %s", async (path) => {
    vi.stubEnv("KYROX_CHAIN_ENV", "base-mainnet");
    const route = (await import(path)) as {
      POST: (request: Request) => Promise<Response>;
    };
    const response = await route.POST(
      new Request("https://kyrox.example/api/trades", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "https://kyrox.example" },
        body: "{}",
      }),
    );
    expect(response.status).toBe(403);
    const payload = (await response.json()) as { code?: string };
    expect(payload.code).toBe("mainnet_read_only");
  });
});

describe("mainnet balances route", () => {
  it("returns 503 when reads are disabled", async () => {
    vi.stubEnv("MAINNET_READS_ENABLED", "false");
    const route = (await import("../app/api/mainnet/balances/route.js")) as {
      GET: (request: Request) => Promise<Response>;
    };
    const response = await route.GET(
      new Request(`https://kyrox.example/api/mainnet/balances?address=${ADDRESS}`),
    );
    expect(response.status).toBe(503);
    const payload = (await response.json()) as { code?: string };
    expect(payload.code).toBe("mainnet_reads_disabled");
  });

  it("returns 400 without an address", async () => {
    const route = (await import("../app/api/mainnet/balances/route.js")) as {
      GET: (request: Request) => Promise<Response>;
    };
    const response = await route.GET(new Request("https://kyrox.example/api/mainnet/balances"));
    expect(response.status).toBe(400);
    const payload = (await response.json()) as { code?: string };
    expect(payload.code).toBe("invalid_address");
  });
});
