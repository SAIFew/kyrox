import { existsSync } from "node:fs";
import { resolve } from "node:path";

import {
  BASE_MAINNET_ASSETS,
  BASE_MAINNET_CHAIN_ID,
  BASE_MAINNET_PROFILE,
  BASE_MAINNET_PUBLIC_RPC_FALLBACKS,
  MAINNET_TRADE_POLICY,
  calculateMinAmountOut,
  mainnetErc20Assets,
  type Address,
  type MainnetAsset,
} from "@kyrox/core";
import {
  BASE_MAINNET_USDC_ADDRESS,
  KYROX_MAINNET_VAULT_ABI,
  MAINNET_DEFAULT_ADMIN_ROLE,
  encodeMainnetApprove,
  encodeMainnetVaultTrade,
  evaluateMainnetWriteReadiness,
  loadMainnetDeploymentManifest,
  type MainnetVaultManifest,
} from "@kyrox/protocol";
import { createPublicClient, formatUnits, getAddress, http, isAddress } from "viem";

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
  readonly code: string;

  constructor(message: string, code = "invalid_address") {
    super(message);
    this.code = code;
  }
}

export class MainnetTradeUnavailableError extends Error {
  override readonly name = "MainnetTradeUnavailableError";
  readonly code = "mainnet_trade_unavailable";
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

export function resolveMainnetManifestPath(): string {
  const configured = process.env["KYROX_MAINNET_MANIFEST_PATH"]?.trim();
  if (configured && configured.length > 0) return resolve(configured);
  const direct = resolve("deployments/base-mainnet.json");
  if (existsSync(direct)) return direct;
  return resolve("../../deployments/base-mainnet.json");
}

export function loadActiveMainnetManifest(): MainnetVaultManifest | null {
  const path = resolveMainnetManifestPath();
  if (!existsSync(path)) return null;
  try {
    return loadMainnetDeploymentManifest(path);
  } catch {
    return null;
  }
}

/**
 * Returns true ONLY when the deployment targets Base Mainnet,
 * `MAINNET_WRITES_ENABLED=true`, and the manifest passes all fail-closed
 * deployment + owner-approval checks (ADR-0013).
 */
export function isMainnetWritesActive(): boolean {
  if (!isBaseMainnetDeployment() || !mainnetWritesEnabled() || !mainnetReadsEnabled()) return false;
  const manifest = loadActiveMainnetManifest();
  if (manifest === null) return false;
  return evaluateMainnetWriteReadiness(manifest).ready;
}

/**
 * Fail closed at startup if a mainnet deployment asks for writes without a
 * deployed, verified manifest and owner approval (ADR-0013).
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
  if (!mainnetWritesEnabled()) return;
  if (!mainnetReadsEnabled()) {
    throw new MainnetConfigurationError(
      "MAINNET_WRITES_ENABLED=true requires MAINNET_READS_ENABLED=true for vault preflight checks.",
    );
  }

  const manifest = loadActiveMainnetManifest();
  if (manifest === null) {
    throw new MainnetConfigurationError(
      "MAINNET_WRITES_ENABLED=true requires a valid deployments/base-mainnet.json manifest with Owner approval.",
    );
  }
  const readiness = evaluateMainnetWriteReadiness(manifest);
  if (!readiness.ready) {
    throw new MainnetConfigurationError(
      `Mainnet writes are blocked. Owner approval, a deployed vault manifest, and verified contracts are required: ${readiness.reasons.join(" ")}`,
    );
  }
}

/** Guard helper for mutation routes and tests. Mainnet fails closed unless write-ready. */
export function assertWritesAllowed(): void {
  if (!isBaseMainnetDeployment()) return;
  if (isMainnetWritesActive()) return;
  throw new MainnetWriteBlockedError(
    "Base Mainnet vault writes are not active. No transaction is prepared, signed, or broadcast.",
  );
}

/**
 * Dedicated ADR-0013 vault-write guard. Unlike the generic testnet mutation
 * guard, this never allows a non-mainnet environment to prepare mainnet
 * calldata, even when a deployed manifest is shared with that environment.
 */
export function assertMainnetVaultWritesAllowed(): void {
  if (isBaseMainnetDeployment() && isMainnetWritesActive()) return;
  throw new MainnetWriteBlockedError(
    "Base Mainnet vault writes are blocked by the deployment and owner-approval gates.",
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

type MainnetClient = ReturnType<typeof clientFor>;
type MainnetRpcMode = "configured" | "public-fallback";

/** Create a pinned, single-endpoint client. Operations must never mix chains or snapshots. */
function clientFor(candidates: readonly string[]) {
  const url = candidates[0];
  if (url === undefined || candidates.length !== 1) {
    throw new MainnetConfigurationError("A single pinned Base Mainnet RPC candidate is required.");
  }
  assertRpcCandidate(url);
  return createPublicClient({
    chain: {
      id: BASE_MAINNET_CHAIN_ID,
      name: BASE_MAINNET_PROFILE.name,
      nativeCurrency: BASE_MAINNET_PROFILE.nativeCurrency,
      rpcUrls: { default: { http: [url] } },
      contracts: {
        multicall3: { address: MAINNET_MULTICALL3 },
      },
    },
    transport: http(url, { timeout: 8_000, retryCount: 0 }),
  });
}

async function assertMainnetChain(client: MainnetClient): Promise<void> {
  const chainId = await client.getChainId();
  if (chainId !== BASE_MAINNET_CHAIN_ID) {
    throw new MainnetConfigurationError(
      `RPC reports chain ${chainId}; Base Mainnet (${BASE_MAINNET_CHAIN_ID}) is required.`,
    );
  }
}

async function withMainnetClient<T>(
  options: { readonly client?: MainnetClient },
  operation: (client: MainnetClient, rpcMode: MainnetRpcMode) => Promise<T>,
): Promise<T> {
  if (options.client !== undefined) {
    await assertMainnetChain(options.client);
    return operation(options.client, "configured");
  }

  let lastError: unknown;
  for (const url of rpcCandidates()) {
    try {
      const client = clientFor([url]);
      await assertMainnetChain(client);
      const rpcMode = (BASE_MAINNET_PUBLIC_RPC_FALLBACKS as readonly string[]).includes(url)
        ? "public-fallback"
        : "configured";
      return await operation(client, rpcMode);
    } catch (error) {
      if (
        error instanceof MainnetConfigurationError ||
        error instanceof MainnetInputError ||
        error instanceof MainnetTradeUnavailableError ||
        error instanceof MainnetWriteBlockedError
      ) {
        throw error;
      }
      lastError = error;
    }
  }
  throw new MainnetConfigurationError(
    `Every Base Mainnet RPC candidate failed the read-only operation${lastError instanceof Error ? ` (${lastError.name})` : ""}.`,
  );
}

/**
 * Bounded read-only health probe for the status page. It verifies the RPC chain
 * id and latest block, and deliberately does not read any user data.
 */
export async function probeMainnetRpc(): Promise<{
  readonly chainId: number;
  readonly blockNumber: bigint;
}> {
  return withMainnetClient({}, async (client) => ({
    chainId: BASE_MAINNET_CHAIN_ID,
    blockNumber: await client.getBlockNumber(),
  }));
}

/**
 * Read native and verified ERC-20 balances for any public address.
 *
 * This performs JSON-RPC reads only. It does not connect a wallet, request a
 * signature, estimate gas, or broadcast anything. Each attempt is pinned to one
 * chain-verified RPC endpoint and one block; candidates are tried in order.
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

  return withMainnetClient(options, async (client, rpcMode) => {
    const erc20Assets = mainnetErc20Assets();
    const blockNumber = await client.getBlockNumber();
    const [nativeBalance, multicall] = await Promise.all([
      client.getBalance({ address, blockNumber }),
      client.multicall({
        blockNumber,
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
      rpcMode,
    });
  });
}

export interface MainnetVaultStatusResult {
  readonly chainId: typeof BASE_MAINNET_CHAIN_ID;
  readonly deployed: boolean;
  readonly writesActive: boolean;
  readonly vaultAddress: Address | null;
  readonly usdcAddress: Address;
  readonly blockNumber: string | null;
  readonly readinessReasons: readonly string[];
  readonly paused: boolean | null;
  readonly solvency: {
    readonly reserveUsdc: string;
    readonly liabilitiesUsdc: string;
    readonly requiredReserveUsdc: string;
    readonly excessUsdc: string;
    readonly solvent: boolean;
  } | null;
  readonly riskParams: {
    readonly spreadBps: number;
    readonly collateralRatioBps: number;
    readonly maxTradeUsdc: string;
    readonly dailyLimitUsdc: string;
  } | null;
  readonly assets: readonly {
    readonly symbol: string;
    readonly address: Address;
    readonly feedAddress: Address;
    readonly decimals: number;
    readonly verified: boolean;
  }[];
  readonly asOf: string;
}

/**
 * Read live Base Mainnet vault solvency and risk parameters when deployed, or
 * return honest read-only / unpopulated status without throwing.
 */
export async function readMainnetVaultStatus(
  options: { readonly now?: Date; readonly client?: ReturnType<typeof clientFor> } = {},
): Promise<MainnetVaultStatusResult> {
  const asOf = (options.now ?? new Date()).toISOString();
  const manifest = loadActiveMainnetManifest();
  if (manifest === null) {
    return {
      chainId: BASE_MAINNET_CHAIN_ID,
      deployed: false,
      writesActive: false,
      vaultAddress: null,
      usdcAddress: BASE_MAINNET_USDC_ADDRESS,
      blockNumber: null,
      readinessReasons: ["deployments/base-mainnet.json is missing or invalid."],
      paused: null,
      solvency: null,
      riskParams: null,
      assets: [],
      asOf,
    };
  }

  const readiness = evaluateMainnetWriteReadiness(manifest);
  const assets = Object.entries(manifest.assets).map(([symbol, a]) => ({
    symbol,
    address: a.address,
    feedAddress: a.feedAddress,
    decimals: a.decimals,
    verified: a.verified,
  }));

  if (manifest.status !== "deployed" || !manifest.contracts.vault) {
    return {
      chainId: BASE_MAINNET_CHAIN_ID,
      deployed: false,
      writesActive: false,
      vaultAddress: manifest.contracts.vault ?? null,
      usdcAddress: manifest.contracts.usdc ?? BASE_MAINNET_USDC_ADDRESS,
      blockNumber: null,
      readinessReasons: readiness.reasons,
      paused: null,
      solvency: null,
      riskParams: null,
      assets,
      asOf,
    };
  }

  const vaultAddress = manifest.contracts.vault;
  if (!mainnetReadsEnabled()) {
    return {
      chainId: BASE_MAINNET_CHAIN_ID,
      deployed: true,
      writesActive: false,
      vaultAddress,
      usdcAddress: manifest.contracts.usdc ?? BASE_MAINNET_USDC_ADDRESS,
      blockNumber: null,
      readinessReasons: [
        ...readiness.reasons,
        "MAINNET_READS_ENABLED is false; live vault state is unavailable.",
      ],
      paused: null,
      solvency: null,
      riskParams: null,
      assets,
      asOf,
    };
  }

  return withMainnetClient(options, async (client) => {
    const blockNumber = await client.getBlockNumber();
    const [paused, sol, risk] = await Promise.all([
      client.readContract({
        address: vaultAddress,
        abi: KYROX_MAINNET_VAULT_ABI,
        functionName: "paused",
        blockNumber,
      }),
      client.readContract({
        address: vaultAddress,
        abi: KYROX_MAINNET_VAULT_ABI,
        functionName: "solvency",
        blockNumber,
      }),
      client.readContract({
        address: vaultAddress,
        abi: KYROX_MAINNET_VAULT_ABI,
        functionName: "riskParams",
        blockNumber,
      }),
    ]);

    return {
      chainId: BASE_MAINNET_CHAIN_ID,
      deployed: true,
      writesActive: isMainnetWritesActive(),
      vaultAddress,
      usdcAddress: manifest.contracts.usdc ?? BASE_MAINNET_USDC_ADDRESS,
      blockNumber: blockNumber.toString(),
      readinessReasons: readiness.reasons,
      paused,
      solvency: {
        reserveUsdc: formatUnits(sol[0], 6),
        liabilitiesUsdc: formatUnits(sol[1], 6),
        requiredReserveUsdc: formatUnits(sol[2], 6),
        excessUsdc: formatUnits(sol[3], 6),
        solvent: sol[4],
      },
      riskParams: {
        spreadBps: risk[0],
        collateralRatioBps: risk[1],
        maxTradeUsdc: formatUnits(risk[2], 6),
        dailyLimitUsdc: formatUnits(risk[3], 6),
      },
      assets,
      asOf,
    };
  });
}

export interface PrepareMainnetTradeInput {
  readonly side: "buy" | "sell";
  readonly symbol: string;
  readonly amountIn: string;
  readonly slippageBps: number;
  readonly deadlineSeconds?: number;
}

export interface PreparedMainnetTradeResult {
  readonly chainId: typeof BASE_MAINNET_CHAIN_ID;
  readonly mode: "unsigned-wallet-calldata";
  readonly warning: string;
  readonly vaultAddress: Address;
  readonly stockToken: Address;
  readonly side: "buy" | "sell";
  readonly amountIn: string;
  readonly quotedAmountOut: string;
  readonly minAmountOut: string;
  readonly deadline: number;
  readonly approveTx: { readonly to: Address; readonly data: string; readonly value: "0" };
  readonly tradeTx: { readonly to: Address; readonly data: string; readonly value: "0" };
}

/**
 * Prepare unsigned `approve` + `buy`/`sell` calldata for `KyroxMainnetVault`.
 *
 * Fails closed unless `MAINNET_WRITES_ENABLED=true` AND `deployments/base-mainnet.json`
 * is deployed, verified, and carries owner approval. Never holds keys, signs, or broadcasts.
 */
export async function prepareMainnetVaultTrade(
  input: PrepareMainnetTradeInput,
  options: { readonly nowSeconds?: number; readonly client?: ReturnType<typeof clientFor> } = {},
): Promise<PreparedMainnetTradeResult> {
  assertMainnetVaultWritesAllowed();
  const manifest = loadActiveMainnetManifest();
  if (manifest === null || !manifest.contracts.vault) {
    throw new MainnetWriteBlockedError("Base Mainnet vault manifest is not deployed.");
  }
  const adminSafe = manifest.contracts.adminSafe;
  const sequencerAddress = manifest.contracts.sequencerUptimeFeed;
  if (!adminSafe || !sequencerAddress) {
    throw new MainnetWriteBlockedError(
      "Base Mainnet vault manifest is missing its Safe or sequencer.",
    );
  }

  const asset = manifest.assets[input.symbol];
  if (!asset || !asset.verified) {
    throw new MainnetInputError(
      `Asset ${input.symbol} is not verified in the mainnet manifest.`,
      "invalid_asset",
    );
  }

  if (!/^\d+$/.test(input.amountIn)) {
    throw new MainnetInputError(
      "amountIn must be a positive decimal base-unit integer string.",
      "invalid_amount",
    );
  }
  const amountIn = BigInt(input.amountIn);
  if (amountIn <= 0n || amountIn > 2n ** 256n - 1n) {
    throw new MainnetInputError("amountIn must be a positive uint256.", "invalid_amount");
  }
  if (input.side === "buy") {
    if (amountIn < MAINNET_TRADE_POLICY.minTradeUsdc) {
      throw new MainnetInputError("Trade is below the mainnet minimum size.", "invalid_amount");
    }
    if (amountIn > MAINNET_TRADE_POLICY.maxTradeUsdc) {
      throw new MainnetInputError("Trade exceeds the mainnet per-trade limit.", "invalid_amount");
    }
  }
  if (!Number.isInteger(input.slippageBps) || input.slippageBps < 0 || input.slippageBps > 500) {
    throw new MainnetInputError(
      "slippageBps must be an integer between 0 and 500.",
      "invalid_slippage",
    );
  }
  const requestedTtl = input.deadlineSeconds ?? 300;
  if (!Number.isSafeInteger(requestedTtl)) {
    throw new MainnetInputError("deadlineSeconds must be an integer.", "invalid_deadline");
  }
  const nowSeconds = options.nowSeconds ?? Math.floor(Date.now() / 1_000);
  if (!Number.isSafeInteger(nowSeconds) || nowSeconds < 0) {
    throw new MainnetInputError("The trade deadline clock is invalid.", "invalid_deadline");
  }
  const ttl = Math.min(Math.max(requestedTtl, 60), 900);
  const deadline = nowSeconds + ttl;

  const vaultAddress = manifest.contracts.vault;
  const usdcAddress = manifest.contracts.usdc ?? BASE_MAINNET_USDC_ADDRESS;

  return withMainnetClient(options, async (client) => {
    const blockNumber = await client.getBlockNumber();
    const [vaultUsdc, vaultSequencer, paused, risk, assetState, safeCode, safeIsAdmin] =
      await Promise.all([
        client.readContract({
          address: vaultAddress,
          abi: KYROX_MAINNET_VAULT_ABI,
          functionName: "usdc",
          blockNumber,
        }),
        client.readContract({
          address: vaultAddress,
          abi: KYROX_MAINNET_VAULT_ABI,
          functionName: "sequencerUptimeFeed",
          blockNumber,
        }),
        client.readContract({
          address: vaultAddress,
          abi: KYROX_MAINNET_VAULT_ABI,
          functionName: "paused",
          blockNumber,
        }),
        client.readContract({
          address: vaultAddress,
          abi: KYROX_MAINNET_VAULT_ABI,
          functionName: "riskParams",
          blockNumber,
        }),
        client.readContract({
          address: vaultAddress,
          abi: KYROX_MAINNET_VAULT_ABI,
          functionName: "assetConfig",
          args: [asset.address],
          blockNumber,
        }),
        client.getCode({ address: adminSafe, blockNumber }),
        client.readContract({
          address: vaultAddress,
          abi: KYROX_MAINNET_VAULT_ABI,
          functionName: "hasRole",
          args: [MAINNET_DEFAULT_ADMIN_ROLE, adminSafe],
          blockNumber,
        }),
      ]);

    if (
      vaultUsdc.toLowerCase() !== usdcAddress.toLowerCase() ||
      vaultSequencer.toLowerCase() !== sequencerAddress.toLowerCase() ||
      safeCode === undefined ||
      safeCode === "0x" ||
      !safeIsAdmin
    ) {
      throw new MainnetWriteBlockedError(
        "On-chain vault identity or Safe administration does not match the approved manifest.",
      );
    }
    if (
      !assetState[0] ||
      assetState[2] !== asset.decimals ||
      assetState[5].toLowerCase() !== asset.feedAddress.toLowerCase()
    ) {
      throw new MainnetWriteBlockedError(
        "On-chain asset configuration does not match the approved manifest.",
      );
    }
    if (paused) {
      throw new MainnetTradeUnavailableError("The mainnet vault is paused.");
    }
    if (input.side === "buy" && !assetState[1]) {
      throw new MainnetTradeUnavailableError(`Buying ${input.symbol} is currently disabled.`);
    }

    const quotedAmountOut = await client.readContract({
      address: vaultAddress,
      abi: KYROX_MAINNET_VAULT_ABI,
      functionName: input.side === "buy" ? "quoteBuy" : "quoteSell",
      args: [asset.address, amountIn],
      blockNumber,
    });
    if (quotedAmountOut <= 0n) {
      throw new MainnetInputError("Vault quote returned zero output.", "invalid_amount");
    }
    const liveNotional = input.side === "buy" ? amountIn : quotedAmountOut;
    if (liveNotional > risk[2]) {
      throw new MainnetTradeUnavailableError("Trade exceeds the vault's live per-trade limit.");
    }

    const minAmountOut = calculateMinAmountOut(quotedAmountOut, input.slippageBps);
    const approveToken = input.side === "buy" ? usdcAddress : asset.address;
    const approveTx = encodeMainnetApprove(approveToken, vaultAddress, amountIn);
    const tradeTx = encodeMainnetVaultTrade(vaultAddress, {
      side: input.side,
      stockToken: asset.address,
      amountIn,
      minAmountOut,
      deadline,
    });

    return {
      chainId: BASE_MAINNET_CHAIN_ID,
      mode: "unsigned-wallet-calldata",
      warning:
        "Real-money Base Mainnet transaction using USDC. Verify the contract address, token amounts, and slippage in your wallet before signing.",
      vaultAddress,
      stockToken: asset.address,
      side: input.side,
      amountIn: amountIn.toString(),
      quotedAmountOut: quotedAmountOut.toString(),
      minAmountOut: minAmountOut.toString(),
      deadline,
      approveTx: { to: approveTx.to, data: approveTx.data, value: "0" },
      tradeTx: { to: tradeTx.to, data: tradeTx.data, value: "0" },
    };
  });
}
