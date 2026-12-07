import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
  prepareMainnetVaultTrade,
  readMainnetVaultStatus,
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
    vi.stubEnv("MAINNET_READS_ENABLED", "true");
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
    "../app/api/mainnet/trades/prepare/route.js",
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

  it("never prepares mainnet vault calldata from a non-mainnet environment", async () => {
    vi.stubEnv("KYROX_CHAIN_ENV", "base-sepolia");
    vi.stubEnv("MAINNET_READS_ENABLED", "true");
    vi.stubEnv("MAINNET_WRITES_ENABLED", "true");
    const route = (await import("../app/api/mainnet/trades/prepare/route.js")) as {
      POST: (request: Request) => Promise<Response>;
    };
    const response = await route.POST(
      new Request("https://kyrox.example/api/mainnet/trades/prepare", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "https://kyrox.example" },
        body: JSON.stringify({ side: "buy", symbol: "kAAPL", amountIn: "100000000" }),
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

describe("mainnet vault gate and unsigned calldata preparation (ADR-0013)", () => {
  it("reports deployed: false and writesActive: false on the committed read-only manifest", async () => {
    vi.stubEnv("KYROX_CHAIN_ENV", "base-mainnet");
    vi.stubEnv("MAINNET_WRITES_ENABLED", "false");
    const status = await readMainnetVaultStatus();
    expect(status.deployed).toBe(false);
    expect(status.writesActive).toBe(false);
    expect(status.readinessReasons.length).toBeGreaterThan(0);
  });

  it("blocks POST /api/mainnet/trades/prepare when manifest is read-only", async () => {
    vi.stubEnv("KYROX_CHAIN_ENV", "base-mainnet");
    vi.stubEnv("MAINNET_WRITES_ENABLED", "false");
    const route = (await import("../app/api/mainnet/trades/prepare/route.js")) as {
      POST: (request: Request) => Promise<Response>;
    };
    const response = await route.POST(
      new Request("https://kyrox.example/api/mainnet/trades/prepare", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "https://kyrox.example" },
        body: JSON.stringify({
          side: "buy",
          symbol: "kAAPL",
          amountIn: "100000000",
          slippageBps: 50,
        }),
      }),
    );
    expect(response.status).toBe(403);
    const payload = (await response.json()) as { code?: string };
    expect(payload.code).toBe("mainnet_read_only");
  });

  it("allows startup and prepares unsigned calldata only when deployed manifest + ownerApproval are present", async () => {
    const dir = mkdtempSync(join(tmpdir(), "kyrox-mainnet-manifest-"));
    const manifestPath = join(dir, "base-mainnet.json");
    try {
      writeFileSync(
        manifestPath,
        JSON.stringify({
          environment: "base-mainnet",
          chain: "base-mainnet",
          chainId: 8453,
          status: "deployed",
          writesEnabled: true,
          signerConfigured: false,
          contracts: {
            vault: "0x1111111111111111111111111111111111111111",
            usdc: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
            sequencerUptimeFeed: "0xBCF85224fc0756B9Fa45aA7892530B47e10b6433",
            adminSafe: "0x2222222222222222222222222222222222222222",
          },
          assets: {
            kAAPL: {
              address: "0x3333333333333333333333333333333333333333",
              feedAddress: "0x4444444444444444444444444444444444444444",
              decimals: 18,
              verified: true,
            },
          },
          ownerApproval: {
            approver: "Owner",
            approvedAt: "2026-12-04T00:00:00Z",
            auditReportSha256: "b".repeat(64),
            adrRef: "ADR-0013",
          },
        }),
      );

      vi.stubEnv("KYROX_CHAIN_ENV", "base-mainnet");
      vi.stubEnv("MAINNET_READS_ENABLED", "true");
      vi.stubEnv("MAINNET_WRITES_ENABLED", "true");
      vi.stubEnv("KYROX_MAINNET_MANIFEST_PATH", manifestPath);

      expect(() => assertMainnetWriteConfiguration()).not.toThrow();
      expect(() => assertWritesAllowed()).not.toThrow();

      const mockClient = {
        getChainId: vi.fn().mockResolvedValue(8453),
        getBlockNumber: vi.fn().mockResolvedValue(67_000_000n),
        getCode: vi.fn().mockResolvedValue("0x6000"),
        readContract: vi.fn().mockImplementation(({ functionName }: { functionName: string }) => {
          if (functionName === "usdc") {
            return Promise.resolve("0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913");
          }
          if (functionName === "sequencerUptimeFeed") {
            return Promise.resolve("0xBCF85224fc0756B9Fa45aA7892530B47e10b6433");
          }
          if (functionName === "paused") return Promise.resolve(false);
          if (functionName === "hasRole") return Promise.resolve(true);
          if (functionName === "riskParams") {
            return Promise.resolve([100, 15_000, 1_000_000_000n, 5_000_000_000n]);
          }
          if (functionName === "assetConfig") {
            return Promise.resolve([
              true,
              true,
              18,
              8,
              86_400,
              "0x4444444444444444444444444444444444444444",
              1n,
              10_000_000_000n,
              1_000_000_000_000_000_000_000n,
            ]);
          }
          if (functionName === "quoteBuy") {
            return Promise.resolve(432_619_511_139_952_411n);
          }
          return Promise.reject(new Error(`Unexpected read: ${functionName}`));
        }),
      };
      const prepared = await prepareMainnetVaultTrade(
        {
          side: "buy",
          symbol: "kAAPL",
          amountIn: "100000000",
          slippageBps: 50,
          deadlineSeconds: 300,
        },
        {
          nowSeconds: 1_700_000_000,
          client: mockClient as unknown as Parameters<typeof prepareMainnetVaultTrade>[1] extends {
            readonly client?: infer C;
          }
            ? C
            : never,
        },
      );

      expect(prepared.mode).toBe("unsigned-wallet-calldata");
      expect(prepared.chainId).toBe(8453);
      expect(prepared.approveTx.to).toBe("0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913");
      expect(prepared.tradeTx.to).toBe("0x1111111111111111111111111111111111111111");
      expect(prepared.deadline).toBe(1_700_000_300);

      // A shared deployed manifest must never activate mainnet calldata from
      // another app environment, even with the write flag present.
      vi.stubEnv("KYROX_CHAIN_ENV", "base-sepolia");
      await expect(
        prepareMainnetVaultTrade(
          {
            side: "buy",
            symbol: "kAAPL",
            amountIn: "100000000",
            slippageBps: 50,
            deadlineSeconds: 300,
          },
          {
            nowSeconds: 1_700_000_000,
            client: mockClient as unknown as Parameters<
              typeof prepareMainnetVaultTrade
            >[1] extends {
              readonly client?: infer C;
            }
              ? C
              : never,
          },
        ),
      ).rejects.toThrow(MainnetWriteBlockedError);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
