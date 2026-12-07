import { describe, expect, it } from "vitest";
import { decodeFunctionData } from "viem";

import {
  BASE_MAINNET_USDC_ADDRESS,
  ERC20_APPROVE_ABI,
  KYROX_MAINNET_VAULT_ABI,
  MainnetManifestError,
  encodeMainnetApprove,
  encodeMainnetVaultTrade,
  evaluateMainnetWriteReadiness,
  parseMainnetDeploymentManifest,
} from "../src/index.js";

const VAULT = "0x1111111111111111111111111111111111111111" as const;
const SEQUENCER = "0xBCF85224fc0756B9Fa45aA7892530B47e10b6433" as const;
const SAFE = "0x2222222222222222222222222222222222222222" as const;
const STOCK = "0x3333333333333333333333333333333333333333" as const;
const FEED = "0x4444444444444444444444444444444444444444" as const;
const AUDIT_HASH = "a".repeat(64);

function validDeployedRaw() {
  return {
    environment: "base-mainnet",
    chain: "base-mainnet",
    chainId: 8453,
    status: "deployed",
    writesEnabled: true,
    signerConfigured: false,
    contracts: {
      vault: VAULT,
      usdc: BASE_MAINNET_USDC_ADDRESS,
      sequencerUptimeFeed: SEQUENCER,
      adminSafe: SAFE,
    },
    assets: {
      kAAPL: {
        address: STOCK,
        feedAddress: FEED,
        decimals: 18,
        verified: true,
      },
    },
    ownerApproval: {
      approver: "Project Owner",
      approvedAt: "2026-12-04T00:00:00Z",
      auditReportSha256: AUDIT_HASH,
      adrRef: "ADR-0013",
    },
  };
}

describe("mainnet vault manifest & encoding", () => {
  it("parses and approves a complete deployed manifest with ownerApproval", () => {
    const manifest = parseMainnetDeploymentManifest(validDeployedRaw());
    const readiness = evaluateMainnetWriteReadiness(manifest);
    expect(readiness.ready).toBe(true);
    expect(readiness.reasons).toEqual([]);
  });

  it("blocks writes on a read-only manifest", () => {
    const manifest = parseMainnetDeploymentManifest({
      environment: "base-mainnet",
      chain: "base-mainnet",
      chainId: 8453,
      status: "read-only",
      writesEnabled: false,
      signerConfigured: false,
      contracts: {},
      assets: {},
    });
    const readiness = evaluateMainnetWriteReadiness(manifest);
    expect(readiness.ready).toBe(false);
    expect(readiness.reasons.length).toBeGreaterThan(0);
  });

  it("rejects signerConfigured: true", () => {
    expect(() =>
      parseMainnetDeploymentManifest({ ...validDeployedRaw(), signerConfigured: true }),
    ).toThrow(MainnetManifestError);
  });

  it("blocks writes if ownerApproval is missing", () => {
    const raw = validDeployedRaw();
    const { ownerApproval: _, ...withoutApproval } = raw;
    const manifest = parseMainnetDeploymentManifest(withoutApproval);
    const readiness = evaluateMainnetWriteReadiness(manifest);
    expect(readiness.ready).toBe(false);
    expect(readiness.reasons.some((r) => /Owner approval/i.test(r))).toBe(true);
  });

  it("blocks writes if contracts.usdc is not canonical Base Mainnet USDC", () => {
    const raw = validDeployedRaw();
    raw.contracts.usdc =
      "0x9999999999999999999999999999999999999999" as typeof BASE_MAINNET_USDC_ADDRESS;
    const manifest = parseMainnetDeploymentManifest(raw);
    const readiness = evaluateMainnetWriteReadiness(manifest);
    expect(readiness.ready).toBe(false);
    expect(readiness.reasons.some((r) => /canonical Base Mainnet USDC/i.test(r))).toBe(true);
  });

  it("rejects missing, non-integer, and out-of-range asset decimals", () => {
    for (const decimals of [undefined, "18", 0, 19, 18.5]) {
      const raw = validDeployedRaw();
      (raw.assets.kAAPL as Record<string, unknown>)["decimals"] = decimals;
      expect(() => parseMainnetDeploymentManifest(raw)).toThrow(/decimals/);
    }
  });

  it("rejects assets outside the approved mainnet symbol registry", () => {
    const raw = validDeployedRaw();
    raw.assets = { kDOGE: raw.assets.kAAPL } as unknown as typeof raw.assets;
    expect(() => parseMainnetDeploymentManifest(raw)).toThrow(/approved mainnet registry/);
  });

  it("rejects placeholder or unrelated owner approval metadata", () => {
    const zeroHash = validDeployedRaw();
    zeroHash.ownerApproval.auditReportSha256 = "0".repeat(64);
    expect(() => parseMainnetDeploymentManifest(zeroHash)).toThrow(/all zeroes/);

    const wrongAdr = validDeployedRaw();
    wrongAdr.ownerApproval.adrRef = "ADR-9999";
    expect(() => parseMainnetDeploymentManifest(wrongAdr)).toThrow(/ADR-0013/);
  });

  it("blocks an approval whose timestamp is in the future", () => {
    const raw = validDeployedRaw();
    raw.ownerApproval.approvedAt = "2026-12-08T00:00:00Z";
    const manifest = parseMainnetDeploymentManifest(raw);
    const readiness = evaluateMainnetWriteReadiness(manifest, Date.parse("2026-12-07T00:00:00Z"));
    expect(readiness.ready).toBe(false);
    expect(readiness.reasons).toContain("Owner approval timestamp is in the future.");
  });

  it("blocks writes when any verified asset has a zero token or feed address", () => {
    const raw = validDeployedRaw();
    (raw.assets as Record<string, unknown>)["kNVDA"] = {
      address: "0x0000000000000000000000000000000000000000",
      feedAddress: FEED,
      decimals: 18,
      verified: true,
    };
    const readiness = evaluateMainnetWriteReadiness(parseMainnetDeploymentManifest(raw));
    expect(readiness.ready).toBe(false);
    expect(readiness.reasons.some((reason) => reason.includes("kNVDA"))).toBe(true);
  });

  it("encodes unsigned ERC-20 approve and vault buy/sell calldata", () => {
    const approveTx = encodeMainnetApprove(BASE_MAINNET_USDC_ADDRESS, VAULT, 100_000_000n);
    expect(approveTx.to).toBe(BASE_MAINNET_USDC_ADDRESS);
    expect(approveTx.value).toBe(0n);
    const decodedApprove = decodeFunctionData({ abi: ERC20_APPROVE_ABI, data: approveTx.data });
    expect(decodedApprove.functionName).toBe("approve");
    expect(decodedApprove.args).toEqual([VAULT, 100_000_000n]);

    const buyTx = encodeMainnetVaultTrade(VAULT, {
      side: "buy",
      stockToken: STOCK,
      amountIn: 100_000_000n,
      minAmountOut: 400_000_000_000_000_000n,
      deadline: 1_800_000_000,
    });
    expect(buyTx.to).toBe(VAULT);
    expect(buyTx.value).toBe(0n);
    const decodedBuy = decodeFunctionData({ abi: KYROX_MAINNET_VAULT_ABI, data: buyTx.data });
    expect(decodedBuy.functionName).toBe("buy");
    expect(decodedBuy.args).toEqual([
      STOCK,
      100_000_000n,
      400_000_000_000_000_000n,
      1_800_000_000n,
    ]);
  });
});
