import { readFileSync } from "node:fs";
import { encodeFunctionData, parseAbi, type Hex } from "viem";

import { BASE_MAINNET_CHAIN_ID, MAINNET_SYNTHETIC_SYMBOLS, type Address } from "@kyrox/core";

import type { UnsignedTransaction } from "./encoding.js";

/** Canonical Circle USDC on Base Mainnet (chain 8453). */
export const BASE_MAINNET_USDC_ADDRESS =
  "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" as const satisfies Address;
export const MAINNET_DEFAULT_ADMIN_ROLE = `0x${"0".repeat(64)}` as const;

const ADDRESS_PATTERN = /^0x[0-9a-fA-F]{40}$/;
const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";
const SHA256_PATTERN = /^[0-9a-fA-F]{64}$/;

export const KYROX_MAINNET_VAULT_ABI = parseAbi([
  "function usdc() view returns (address)",
  "function sequencerUptimeFeed() view returns (address)",
  "function paused() view returns (bool)",
  "function riskParams() view returns (uint16 spreadBps, uint32 collateralRatioBps, uint256 maxTradeUsdc, uint256 dailyLimitUsdc)",
  "function assetConfig(address stock) view returns (bool listed, bool buyEnabled, uint8 stockDecimals, uint8 feedDecimals, uint32 maxFeedAgeSeconds, address feed, uint256 minPriceUsdc, uint256 maxPriceUsdc, uint256 supplyCap)",
  "function assets() view returns (address[])",
  "function solvency() view returns (uint256 reserve, uint256 liabilities, uint256 requiredReserve, uint256 excess, bool solvent)",
  "function dailyVolume(address account, uint256 day) view returns (uint256)",
  "function currentDay() view returns (uint256)",
  "function hasRole(bytes32 role, address account) view returns (bool)",
  "function quoteBuy(address stock, uint256 usdcIn) view returns (uint256)",
  "function quoteSell(address stock, uint256 stockIn) view returns (uint256)",
  "function buy(address stock, uint256 usdcIn, uint256 minStockOut, uint256 deadline) returns (uint256 stockOut)",
  "function sell(address stock, uint256 stockIn, uint256 minUsdcOut, uint256 deadline) returns (uint256 usdcOut)",
]);

export const ERC20_APPROVE_ABI = parseAbi([
  "function approve(address spender, uint256 amount) returns (bool)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function balanceOf(address account) view returns (uint256)",
  "function decimals() view returns (uint8)",
]);

export const AGGREGATOR_V3_ABI = parseAbi([
  "function decimals() view returns (uint8)",
  "function description() view returns (string)",
  "function latestRoundData() view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)",
]);

export interface MainnetOwnerApproval {
  readonly approver: string;
  readonly approvedAt: string;
  readonly auditReportSha256: string;
  readonly adrRef: string;
}

export interface MainnetAssetDeployment {
  readonly address: Address;
  readonly feedAddress: Address;
  readonly decimals: number;
  readonly verified: boolean;
}

export interface MainnetVaultManifest {
  readonly environment: "base-mainnet";
  readonly chain: "base-mainnet";
  readonly chainId: typeof BASE_MAINNET_CHAIN_ID;
  readonly status: "read-only" | "deployed";
  readonly writesEnabled: boolean;
  readonly signerConfigured: boolean;
  readonly contracts: {
    readonly vault?: Address;
    readonly usdc?: Address;
    readonly sequencerUptimeFeed?: Address;
    readonly adminSafe?: Address;
  };
  readonly assets: Readonly<Record<string, MainnetAssetDeployment>>;
  readonly ownerApproval?: MainnetOwnerApproval;
}

export class MainnetManifestError extends Error {
  override readonly name = "MainnetManifestError";
}

function isNonZeroAddress(value: unknown): value is Address {
  return (
    typeof value === "string" && ADDRESS_PATTERN.test(value) && value.toLowerCase() !== ZERO_ADDRESS
  );
}

function parseAddressField(obj: Record<string, unknown>, key: string): Address | undefined {
  const val = obj[key];
  if (val === undefined || val === null || val === "") return undefined;
  if (typeof val !== "string" || !ADDRESS_PATTERN.test(val)) {
    throw new MainnetManifestError(`Invalid address in mainnet manifest field "${key}".`);
  }
  return val as Address;
}

function parseOwnerApproval(raw: unknown): MainnetOwnerApproval | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== "object") {
    throw new MainnetManifestError("ownerApproval must be an object.");
  }
  const obj = raw as Record<string, unknown>;
  const approver = typeof obj["approver"] === "string" ? obj["approver"].trim() : "";
  const approvedAt = typeof obj["approvedAt"] === "string" ? obj["approvedAt"].trim() : "";
  const auditReportSha256 =
    typeof obj["auditReportSha256"] === "string" ? obj["auditReportSha256"].trim() : "";
  const adrRef = typeof obj["adrRef"] === "string" ? obj["adrRef"].trim() : "";

  if (!approver || !approvedAt || !SHA256_PATTERN.test(auditReportSha256) || !adrRef) {
    throw new MainnetManifestError(
      "ownerApproval requires non-empty approver, approvedAt, adrRef, and 64-hex auditReportSha256.",
    );
  }
  if (adrRef !== "ADR-0013") {
    throw new MainnetManifestError("ownerApproval.adrRef must be ADR-0013.");
  }
  if (/^0+$/.test(auditReportSha256)) {
    throw new MainnetManifestError("ownerApproval.auditReportSha256 cannot be all zeroes.");
  }
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(approvedAt) ||
    Number.isNaN(Date.parse(approvedAt))
  ) {
    throw new MainnetManifestError("ownerApproval.approvedAt must be a valid ISO-8601 UTC date.");
  }
  return { approver, approvedAt, auditReportSha256, adrRef };
}

export function parseMainnetDeploymentManifest(raw: unknown): MainnetVaultManifest {
  if (typeof raw !== "object" || raw === null) {
    throw new MainnetManifestError("Mainnet manifest must be a JSON object.");
  }
  const obj = raw as Record<string, unknown>;
  if (obj["chainId"] !== BASE_MAINNET_CHAIN_ID) {
    throw new MainnetManifestError(
      `Mainnet manifest must specify chainId ${BASE_MAINNET_CHAIN_ID}.`,
    );
  }
  if (obj["environment"] !== "base-mainnet" || obj["chain"] !== "base-mainnet") {
    throw new MainnetManifestError('Mainnet manifest must target "base-mainnet".');
  }
  const status = obj["status"];
  if (status !== "read-only" && status !== "deployed") {
    throw new MainnetManifestError('Mainnet manifest status must be "read-only" or "deployed".');
  }
  if (typeof obj["writesEnabled"] !== "boolean" || typeof obj["signerConfigured"] !== "boolean") {
    throw new MainnetManifestError("writesEnabled and signerConfigured must be booleans.");
  }
  if (obj["signerConfigured"] === true) {
    throw new MainnetManifestError(
      "Server-side signing is forbidden on Base Mainnet. signerConfigured must remain false.",
    );
  }

  const contractsRaw =
    typeof obj["contracts"] === "object" && obj["contracts"] !== null
      ? (obj["contracts"] as Record<string, unknown>)
      : {};
  const vault = parseAddressField(contractsRaw, "vault");
  const usdc = parseAddressField(contractsRaw, "usdc");
  const sequencerUptimeFeed = parseAddressField(contractsRaw, "sequencerUptimeFeed");
  const adminSafe = parseAddressField(contractsRaw, "adminSafe");

  const assetsRaw =
    typeof obj["assets"] === "object" && obj["assets"] !== null
      ? (obj["assets"] as Record<string, unknown>)
      : {};
  const assets: Record<string, MainnetAssetDeployment> = {};
  for (const [symbol, entry] of Object.entries(assetsRaw)) {
    if (!(MAINNET_SYNTHETIC_SYMBOLS as readonly string[]).includes(symbol)) {
      throw new MainnetManifestError(`Asset ${symbol} is not in the approved mainnet registry.`);
    }
    if (typeof entry !== "object" || entry === null) {
      throw new MainnetManifestError(`Asset ${symbol} entry is malformed.`);
    }
    const a = entry as Record<string, unknown>;
    const address = parseAddressField(a, "address");
    const feedAddress = parseAddressField(a, "feedAddress");
    const decimals = a["decimals"];
    if (
      typeof decimals !== "number" ||
      !Number.isInteger(decimals) ||
      decimals < 1 ||
      decimals > 18
    ) {
      throw new MainnetManifestError(`Asset ${symbol} decimals must be an integer from 1 to 18.`);
    }
    const verified = a["verified"] === true;
    if (!address || !feedAddress) {
      throw new MainnetManifestError(`Asset ${symbol} requires address and feedAddress.`);
    }
    assets[symbol] = { address, feedAddress, decimals, verified };
  }

  const ownerApproval = parseOwnerApproval(obj["ownerApproval"]);

  return {
    environment: "base-mainnet",
    chain: "base-mainnet",
    chainId: BASE_MAINNET_CHAIN_ID,
    status,
    writesEnabled: obj["writesEnabled"],
    signerConfigured: false,
    contracts: {
      ...(vault ? { vault } : {}),
      ...(usdc ? { usdc } : {}),
      ...(sequencerUptimeFeed ? { sequencerUptimeFeed } : {}),
      ...(adminSafe ? { adminSafe } : {}),
    },
    assets,
    ...(ownerApproval ? { ownerApproval } : {}),
  };
}

export function loadMainnetDeploymentManifest(filePath: string): MainnetVaultManifest {
  const raw = JSON.parse(readFileSync(filePath, "utf8")) as unknown;
  return parseMainnetDeploymentManifest(raw);
}

export interface MainnetWriteReadiness {
  readonly ready: boolean;
  readonly reasons: readonly string[];
}

/**
 * Pure fail-closed check: returns `ready: true` ONLY when the manifest is
 * deployed, verified, points to canonical Base Mainnet USDC, lists at least one
 * verified synthetic asset, and carries a complete owner approval record.
 */
export function evaluateMainnetWriteReadiness(
  manifest: MainnetVaultManifest,
  nowMs = Date.now(),
): MainnetWriteReadiness {
  const reasons: string[] = [];
  if (manifest.status !== "deployed") {
    reasons.push('Manifest status is not "deployed".');
  }
  if (!manifest.writesEnabled) {
    reasons.push("Manifest writesEnabled is false.");
  }
  if (manifest.signerConfigured) {
    reasons.push("signerConfigured must be false (non-custodial unsigned calldata only).");
  }
  if (!isNonZeroAddress(manifest.contracts.vault)) {
    reasons.push("Manifest contracts.vault is missing or zero.");
  }
  if (
    !isNonZeroAddress(manifest.contracts.usdc) ||
    manifest.contracts.usdc.toLowerCase() !== BASE_MAINNET_USDC_ADDRESS.toLowerCase()
  ) {
    reasons.push(
      `Manifest contracts.usdc must be canonical Base Mainnet USDC (${BASE_MAINNET_USDC_ADDRESS}).`,
    );
  }
  if (!isNonZeroAddress(manifest.contracts.sequencerUptimeFeed)) {
    reasons.push("Manifest contracts.sequencerUptimeFeed is missing or zero.");
  }
  if (!isNonZeroAddress(manifest.contracts.adminSafe)) {
    reasons.push("Manifest contracts.adminSafe is missing or zero.");
  }
  for (const [symbol, asset] of Object.entries(manifest.assets)) {
    if (!asset.verified) continue;
    if (!isNonZeroAddress(asset.address) || !isNonZeroAddress(asset.feedAddress)) {
      reasons.push(`Verified asset ${symbol} has a missing or zero token/feed address.`);
    }
  }
  const verifiedAssets = Object.entries(manifest.assets).filter(
    ([, a]) => a.verified && isNonZeroAddress(a.address) && isNonZeroAddress(a.feedAddress),
  );
  if (verifiedAssets.length === 0) {
    reasons.push("At least one verified synthetic stock asset with a Chainlink feed is required.");
  }
  if (!manifest.ownerApproval) {
    reasons.push("Owner approval record (approver, date, auditReportSha256, adrRef) is missing.");
  } else if (Date.parse(manifest.ownerApproval.approvedAt) > nowMs) {
    reasons.push("Owner approval timestamp is in the future.");
  }
  return { ready: reasons.length === 0, reasons };
}

/** Build unsigned ERC-20 `approve(spender, amount)` calldata for the user's wallet. */
export function encodeMainnetApprove(
  token: Address,
  spender: Address,
  amount: bigint,
): UnsignedTransaction {
  return {
    to: token,
    data: encodeFunctionData({
      abi: ERC20_APPROVE_ABI,
      functionName: "approve",
      args: [spender, amount],
    }) as Hex,
    value: 0n,
  };
}

export interface MainnetVaultTradeRequest {
  readonly side: "buy" | "sell";
  readonly stockToken: Address;
  readonly amountIn: bigint;
  readonly minAmountOut: bigint;
  readonly deadline: number;
}

/** Build unsigned `KyroxMainnetVault.buy` or `.sell` calldata for the user's wallet. */
export function encodeMainnetVaultTrade(
  vault: Address,
  request: MainnetVaultTradeRequest,
): UnsignedTransaction {
  return {
    to: vault,
    data: encodeFunctionData({
      abi: KYROX_MAINNET_VAULT_ABI,
      functionName: request.side,
      args: [request.stockToken, request.amountIn, request.minAmountOut, BigInt(request.deadline)],
    }) as Hex,
    value: 0n,
  };
}
