import {
  BASE_MAINNET_ASSETS,
  BASE_MAINNET_CHAIN_ID,
  BASE_MAINNET_PROFILE,
  BASE_MAINNET_PUBLIC_RPC_FALLBACKS,
  mainnetErc20Assets,
  type Address,
  type MainnetAsset,
} from "@kyrox/core";
import { createPublicClient, fallback, formatUnits, getAddress, http, isAddress } from "viem";

import { isBaseMainnetDeployment } from "../chain-env.js";

/**
 * Base Mainnet read-only configuration.
 *
 * Mainnet writes are disabled by construction in this release. Enabling
 * `MAINNET_WRITES_ENABLED` does not add a signer or broadcast path; it only
 * makes the guard refuse to start. A future release must add an approved,
 * separately reviewed write path.
 */
export class MainnetConfigurationError extends Error {
  override readonly name = "MainnetConfigurationError";
}

export class MainnetReadsDisabledError extends Error {
  override readonly name = "MainnetReadsDisabledError";
}

export class MainnetWriteBlockedError extends Error {
  override readonly name = "MainnetWriteBlockedError";
  readonly code = "mainnet_read_only";
}

export class MainnetInputError extends Error {
  override readonly name = "MainnetInputError";
  readonly code = "invalid_address";
}

function booleanFlag(name: string, fallbackValue: boolean): boolean {
  const raw = process.env[name]?.trim().toLowerCase();
  if (raw === undefined || raw.length === 0) return fallbackValue;
  if (raw === "1" || raw === "true" || raw === "yes") return true;
  if (raw === "0" || raw === "false" || raw === "no") return false;
  throw new MainnetConfigurationError(`${name} must be true/false or 1/0.`);
}

export function mainnetWritesEnabled(): boolean {
  return booleanFlag("MAINNET_WRITES_ENABLED", false);
}

export function mainnetReadsEnabled(): boolean {
  return booleanFlag("MAINNET_READS_ENABLED", false);
}

/**
 * Fail closed at startup if a mainnet deployment asks for writes. There is no
 * approved signer, contract, or transaction path in this release.
 */
export function assertMainnetWriteConfiguration(): void {
  if (!isBaseMainnetDeployment()) {
    if (mainnetWritesEnabled()) {
      throw new MainnetConfigurationError(
        "MAINNET_WRITES_ENABLED is set on a non-mainnet deployment. Remove it.",
      );
    }
    return;
  }
  if (mainnetWritesEnabled()) {
    throw new MainnetConfigurationError(
      "Mainnet writes are not implemented. Owner approval, an approved contract, and a reviewed signer path are required before this flag can be enabled.",
    );
  }
}

/** Guard helper for future mutation routes and tests. Mainnet is read-only. */
export function assertWritesAllowed(): void {
  if (!isBaseMainnetDeployment()) return;
  throw new MainnetWriteBlockedError(
    "Base Mainnet is read-only in this release. No transaction is prepared, signed, or broadcast.",
  );
}

export function rpcCandidates(): readonly string[] {
  const candidates: string[] = [];
  const configured = process.env["BASE_MAINNET_RPC_URL"]?.trim();
  if (configured !== undefined && configured.length > 0) candidates.push(configured);
  const extra = process.env["BASE_MAINNET_RPC_FALLBACKS"]?.trim();
  if (extra !== undefined && extra.length > 0) {
    for (const value of extra.split(",")) {
      const candidate = value.trim();
      if (candidate.length > 0) candidates.push(candidate);
    }
  }
  candidates.push(...BASE_MAINNET_PUBLIC_RPC_FALLBACKS);
  return [...new Set(candidates)];
}

function assertRpcCandidate(url: string): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new MainnetConfigurationError("A Base Mainnet RPC candidate is not a valid URL.");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new MainnetConfigurationError("Base Mainnet RPC candidates must use HTTP(S).");
  }
  const loopback =
    parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost" || parsed.hostname === "::1";
  if (parsed.protocol !== "https:" && !loopback) {
    throw new MainnetConfigurationError(
      "Base Mainnet RPC candidates must use HTTPS outside loopback development.",
    );
  }
  if (parsed.username !== "" || parsed.password !== "") {
    throw new MainnetConfigurationError(
      "Base Mainnet RPC credentials must be passed in the URL path or headers, not as URL credentials.",
    );
  }
}

const ERC20_READ_ABI = [
  {
    type: "function",
    name: "decimals",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint8" }],
  },
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
] as const;

export interface MainnetTokenBalance {
  readonly symbol: string;
  readonly name: string;
  readonly address: Address | null;
  readonly kind: "native" | "erc20";
  readonly decimals: number;
  readonly raw: string;
  readonly formatted: string;
  readonly valuation: "none" | "usd-stable";
  /** Only stablecoins may carry a 1:1 USD value in this release. */
  readonly stableUsdValue: string | null;
}

export interface MainnetBalancesResult {
  readonly chainId: typeof BASE_MAINNET_CHAIN_ID;
  readonly chainName: string;
  readonly address: Address;
  readonly blockNumber: string;
  readonly asOf: string;
  readonly balances: readonly MainnetTokenBalance[];
  readonly warnings: readonly string[];
  readonly rpcMode: "configured" | "public-fallback";
}

function tokenBalance(asset: MainnetAsset, raw: bigint, decimals: number): MainnetTokenBalance {
  const formatted = formatUnits(raw, decimals);
  return {
    symbol: asset.symbol,
    name: asset.name,
    address: asset.address,
    kind: asset.kind,
    decimals,
    raw: raw.toString(),
    formatted,
    valuation: asset.valuation,
    stableUsdValue: asset.valuation === "usd-stable" ? formatted : null,
  };
}

/**
 * Pure assembly helper used by tests and the RPC reader. `tokenReads` may be
 * missing when an individual `decimals()`/`balanceOf()` call failed; those
 * assets are skipped with a warning instead of showing a wrong number.
 */
export function assembleMainnetBalances(input: {
  readonly address: Address;
  readonly blockNumber: bigint;
  readonly nativeBalance: bigint;
  readonly tokenReads: Readonly<
    Record<string, { readonly decimals: number | null; readonly raw: bigint | null }>
  >;
  readonly asOf: string;
  readonly rpcMode: "configured" | "public-fallback";
}): MainnetBalancesResult {
  const balances: MainnetTokenBalance[] = [];
  const warnings: string[] = [];
  const native = BASE_MAINNET_ASSETS.find((asset) => asset.kind === "native");
  if (native !== undefined)
    balances.push(tokenBalance(native, input.nativeBalance, native.decimals));

  for (const asset of mainnetErc20Assets()) {
    const read = input.tokenReads[asset.symbol];
    if (read === undefined || read.decimals === null || read.raw === null) {
      warnings.push(`${asset.symbol} balance was unavailable; it is not shown.`);
      continue;
    }
    if (read.decimals !== asset.decimals) {
      warnings.push(
        `${asset.symbol} reports ${read.decimals} decimals on-chain, expected ${asset.decimals}. The balance is hidden.`,
      );
      continue;
    }
    balances.push(tokenBalance(asset, read.raw, read.decimals));
  }

  return {
    chainId: BASE_MAINNET_CHAIN_ID,
    chainName: BASE_MAINNET_PROFILE.name,
    address: input.address,
    blockNumber: input.blockNumber.toString(),
    asOf: input.asOf,
    balances,
    warnings,
    rpcMode: input.rpcMode,
  };
}

const MAINNET_MULTICALL3 = "0xcA11bde05977b3631167028862bE2a173976CA11" as const;

function clientFor(candidates: readonly string[]) {
  for (const url of candidates) assertRpcCandidate(url);
  return createPublicClient({
    chain: {
      id: BASE_MAINNET_CHAIN_ID,
      name: BASE_MAINNET_PROFILE.name,
      nativeCurrency: BASE_MAINNET_PROFILE.nativeCurrency,
      rpcUrls: { default: { http: [candidates[0] ?? BASE_MAINNET_PROFILE.publicRpcUrl] } },
      contracts: {
        multicall3: { address: MAINNET_MULTICALL3 },
      },
    },
    transport: fallback(
      candidates.map((url) => http(url, { timeout: 8_000, retryCount: 1 })),
      { rank: false },
    ),
  });
}

/**
 * Bounded read-only health probe for the status page. It verifies the RPC chain
 * id and latest block, and deliberately does not read any user data.
 */
export async function probeMainnetRpc(): Promise<{
  readonly chainId: number;
  readonly blockNumber: bigint;
}> {
  const candidates = rpcCandidates();
  for (const url of candidates) assertRpcCandidate(url);
  const client = createPublicClient({
    chain: {
      id: BASE_MAINNET_CHAIN_ID,
      name: BASE_MAINNET_PROFILE.name,
      nativeCurrency: BASE_MAINNET_PROFILE.nativeCurrency,
      rpcUrls: { default: { http: [candidates[0] ?? BASE_MAINNET_PROFILE.publicRpcUrl] } },
      contracts: {
        multicall3: { address: MAINNET_MULTICALL3 },
      },
    },
    transport: fallback(
      candidates.map((url) => http(url, { timeout: 2_500, retryCount: 0 })),
      { rank: false },
    ),
  });
  const chainId = await client.getChainId();
  if (chainId !== BASE_MAINNET_CHAIN_ID) {
    throw new MainnetConfigurationError(
      `RPC reports chain ${chainId}; Base Mainnet (${BASE_MAINNET_CHAIN_ID}) is required.`,
    );
  }
  return { chainId, blockNumber: await client.getBlockNumber() };
}

/**
 * Read native and verified ERC-20 balances for any public address.
 *
 * This performs JSON-RPC reads only. It does not connect a wallet, request a
 * signature, estimate gas, or broadcast anything. RPC candidates are tried in
 * order, with viem's fallback transport handling timeouts and 429 responses.
 */
export async function readMainnetBalances(
  addressInput: string,
  options: { readonly now?: Date; readonly client?: ReturnType<typeof clientFor> } = {},
): Promise<MainnetBalancesResult> {
  if (!mainnetReadsEnabled()) {
    throw new MainnetReadsDisabledError(
      "Base Mainnet reads are not enabled on this deployment (MAINNET_READS_ENABLED).",
    );
  }
  const trimmed = addressInput.trim();
  if (!isAddress(trimmed)) {
    throw new MainnetInputError("A valid 0x-prefixed EVM address is required.");
  }
  const address = getAddress(trimmed);
  const candidates = rpcCandidates();
  const client = options.client ?? clientFor(candidates);

  const chainId = await client.getChainId();
  if (chainId !== BASE_MAINNET_CHAIN_ID) {
    throw new MainnetConfigurationError(
      `RPC reports chain ${chainId}; Base Mainnet (${BASE_MAINNET_CHAIN_ID}) is required.`,
    );
  }

  const erc20Assets = mainnetErc20Assets();
  const [blockNumber, nativeBalance, multicall] = await Promise.all([
    client.getBlockNumber(),
    client.getBalance({ address }),
    client.multicall({
      contracts: erc20Assets.flatMap((asset) => [
        {
          address: asset.address as Address,
          abi: ERC20_READ_ABI,
          functionName: "decimals" as const,
        },
        {
          address: asset.address as Address,
          abi: ERC20_READ_ABI,
          functionName: "balanceOf" as const,
          args: [address] as const,
        },
      ]),
      allowFailure: true,
    }),
  ]);

  const tokenReads: Record<string, { decimals: number | null; raw: bigint | null }> = {};
  erc20Assets.forEach((asset, index) => {
    const decimalsResult = multicall[index * 2];
    const balanceResult = multicall[index * 2 + 1];
    tokenReads[asset.symbol] = {
      decimals:
        decimalsResult?.status === "success" && typeof decimalsResult.result === "number"
          ? decimalsResult.result
          : null,
      raw:
        balanceResult?.status === "success" && typeof balanceResult.result === "bigint"
          ? balanceResult.result
          : null,
    };
  });

  return assembleMainnetBalances({
    address,
    blockNumber,
    nativeBalance,
    tokenReads,
    asOf: (options.now ?? new Date()).toISOString(),
    rpcMode: process.env["BASE_MAINNET_RPC_URL"]?.trim() ? "configured" : "public-fallback",
  });
}
