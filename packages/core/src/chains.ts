/**
 * Chain identities for the KYROX product.
 *
 * Base Sepolia is the writable product chain. Base Mainnet is the production
 * chain and is **read-only** in this release: no private key, signer, or
 * broadcast path is configured for it.
 *
 * Chain identity is data, not a build-time guess. The web application resolves
 * the active profile from `KYROX_CHAIN_ENV` (server) / `NEXT_PUBLIC_CHAIN_ENV`
 * (client) and falls back to Base Sepolia so a misconfigured deployment cannot
 * silently present testnet data as mainnet.
 */

export const BASE_SEPOLIA_CHAIN_ID = 84532 as const;
export const BASE_MAINNET_CHAIN_ID = 8453 as const;

/** Decimal representation of a chain id, e.g. `0x2105` for Base Mainnet. */
export const BASE_SEPOLIA_CHAIN_ID_HEX = "0x14a34" as const;
export const BASE_MAINNET_CHAIN_ID_HEX = "0x2105" as const;

export type ChainEnvironment = "base-sepolia" | "base-mainnet";

export interface ChainProfile {
  readonly environment: ChainEnvironment;
  readonly chainId: number;
  readonly chainIdHex: `0x${string}`;
  readonly name: string;
  /** Public, credential-free RPC suitable for wallet_addEthereumChain. */
  readonly publicRpcUrl: string;
  readonly explorerUrl: string;
  readonly explorerName: string;
  readonly testnet: boolean;
  readonly nativeCurrency: {
    readonly name: string;
    readonly symbol: "ETH";
    readonly decimals: 18;
  };
}

export const BASE_SEPOLIA_PROFILE: ChainProfile = {
  environment: "base-sepolia",
  chainId: BASE_SEPOLIA_CHAIN_ID,
  chainIdHex: BASE_SEPOLIA_CHAIN_ID_HEX,
  name: "Base Sepolia",
  publicRpcUrl: "https://sepolia.base.org",
  explorerUrl: "https://sepolia.basescan.org",
  explorerName: "BaseScan Sepolia",
  testnet: true,
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
};

export const BASE_MAINNET_PROFILE: ChainProfile = {
  environment: "base-mainnet",
  chainId: BASE_MAINNET_CHAIN_ID,
  chainIdHex: BASE_MAINNET_CHAIN_ID_HEX,
  name: "Base Mainnet",
  publicRpcUrl: "https://mainnet.base.org",
  explorerUrl: "https://basescan.org",
  explorerName: "BaseScan",
  testnet: false,
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
};

export const CHAIN_PROFILES: Readonly<Record<ChainEnvironment, ChainProfile>> = {
  "base-sepolia": BASE_SEPOLIA_PROFILE,
  "base-mainnet": BASE_MAINNET_PROFILE,
};

/**
 * Public Base Mainnet RPC fallbacks. Public endpoints can rate-limit or fail;
 * the balance reader treats them as failover candidates, never as a guarantee.
 * Credentialed providers must be supplied through a server-side environment
 * variable and are never returned to the browser.
 */
export const BASE_MAINNET_PUBLIC_RPC_FALLBACKS = [
  "https://mainnet.base.org",
  "https://base.llamarpc.com",
  "https://base-rpc.publicnode.com",
  "https://1rpc.io/base",
  "https://developer-access-mainnet.base.org",
] as const;

export const CHAIN_ENVIRONMENTS: readonly ChainEnvironment[] = ["base-sepolia", "base-mainnet"];

export function isChainEnvironment(value: unknown): value is ChainEnvironment {
  return value === "base-sepolia" || value === "base-mainnet";
}

/**
 * Parse an untrusted chain label. Unknown values fail closed to Base Sepolia so
 * a typo never promotes a testnet deployment to mainnet.
 */
export function parseChainEnvironment(
  value: unknown,
  fallback: ChainEnvironment = "base-sepolia",
): ChainEnvironment {
  if (typeof value !== "string") return fallback;
  const normalized = value.trim().toLowerCase();
  if (normalized === "base-mainnet" || normalized === "mainnet" || normalized === "8453") {
    return "base-mainnet";
  }
  if (
    normalized === "base-sepolia" ||
    normalized === "sepolia" ||
    normalized === "testnet" ||
    normalized === "84532"
  ) {
    return "base-sepolia";
  }
  return fallback;
}

export function chainProfile(environment: ChainEnvironment): ChainProfile {
  return CHAIN_PROFILES[environment];
}

export function chainProfileForId(chainId: number): ChainProfile | null {
  for (const profile of Object.values(CHAIN_PROFILES)) {
    if (profile.chainId === chainId) return profile;
  }
  return null;
}

/**
 * The current product phase still writes only on Base Sepolia. This constant
 * remains the default writing chain; `PRODUCT_CHAIN_ENV` is kept for callers
 * that need the historical value.
 */
export const PRODUCT_CHAIN_ENV: ChainEnvironment = "base-sepolia";

/**
 * Decimal policy.
 *
 * tUSDC is 6dp. Test stock tokens stay at 18dp for Phase 0 unless an ADR
 * changes it. Conversions must always accept an explicit decimals argument so
 * future B20 tokens can be read from the deployed contract instead of assumed.
 */
export const TUSDC_DECIMALS = 6 as const;
export const PHASE0_STOCK_TOKEN_DECIMALS = 18 as const;

export const MAX_TOKEN_DECIMALS = 77 as const;
