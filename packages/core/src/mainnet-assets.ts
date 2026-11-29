/**
 * Verified Base Mainnet assets used by the read-only balance surface.
 *
 * Addresses and decimals follow the Base / ERC-20 conventions in the migration
 * handoff. Every token is still checked on-chain (`decimals()`) before a balance
 * is shown; a mismatch hides the asset instead of displaying a wrong amount.
 *
 * USD valuation is deliberately conservative:
 * - native ETH is reported without a USD price;
 * - USDC is treated as 1:1 USD only because it is the settlement stablecoin;
 * - cbBTC, AERO and VIRTUAL are reported as token quantities only.
 *
 * The product does not have an approved, timestamped price source for these
 * assets on mainnet, so it must not invent a portfolio valuation.
 */

import type { Address } from "./assets.js";
import { BASE_MAINNET_CHAIN_ID } from "./chains.js";

export type MainnetAssetKind = "native" | "erc20";

export interface MainnetAsset {
  readonly symbol: string;
  readonly name: string;
  /** `null` only for the native ETH balance. */
  readonly address: Address | null;
  readonly decimals: number;
  readonly kind: MainnetAssetKind;
  /** How the UI may describe value. Never invent a price. */
  readonly valuation: "none" | "usd-stable";
  readonly source: string;
  readonly verifiedAt: string;
}

const BASE_ASSETS_DOC = "https://docs.base.org/";
const BASE_TOKEN_LIST = "https://github.com/base-org/tokenlist";

/**
 * Mainnet assets. ETH has no contract address. WETH is included because it is
 * a canonical Base predeploy used by many wallets and contracts.
 */
export const BASE_MAINNET_ASSETS: readonly MainnetAsset[] = [
  {
    symbol: "ETH",
    name: "Ether",
    address: null,
    decimals: 18,
    kind: "native",
    valuation: "none",
    source: BASE_ASSETS_DOC,
    verifiedAt: "2026-11-29",
  },
  {
    symbol: "USDC",
    name: "USD Coin",
    address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    decimals: 6,
    kind: "erc20",
    valuation: "usd-stable",
    source: BASE_TOKEN_LIST,
    verifiedAt: "2026-11-29",
  },
  {
    symbol: "WETH",
    name: "Wrapped Ether",
    address: "0x4200000000000000000000000000000000000006",
    decimals: 18,
    kind: "erc20",
    valuation: "none",
    source: BASE_ASSETS_DOC,
    verifiedAt: "2026-11-29",
  },
  {
    symbol: "cbBTC",
    name: "Coinbase Wrapped BTC",
    address: "0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf",
    decimals: 8,
    kind: "erc20",
    valuation: "none",
    source: BASE_TOKEN_LIST,
    verifiedAt: "2026-11-29",
  },
  {
    symbol: "AERO",
    name: "Aerodrome",
    address: "0x940181a94A35A4569E4529A3CDfB74e38FD98631",
    decimals: 18,
    kind: "erc20",
    valuation: "none",
    source: BASE_TOKEN_LIST,
    verifiedAt: "2026-11-29",
  },
  {
    symbol: "VIRTUAL",
    name: "Virtuals Protocol",
    address: "0x0b3e328455c4059EEb9e3f84b5543F74E24e7E1b",
    decimals: 18,
    kind: "erc20",
    valuation: "none",
    source: BASE_TOKEN_LIST,
    verifiedAt: "2026-11-29",
  },
];

export const BASE_MAINNET_ASSET_CHAIN_ID = BASE_MAINNET_CHAIN_ID;

export function mainnetAsset(symbol: string): MainnetAsset | null {
  return BASE_MAINNET_ASSETS.find((asset) => asset.symbol === symbol) ?? null;
}

export function mainnetErc20Assets(): readonly MainnetAsset[] {
  return BASE_MAINNET_ASSETS.filter((asset) => asset.kind === "erc20");
}

export function isVerifiedMainnetAssetAddress(address: string): boolean {
  const normalized = address.toLowerCase();
  return BASE_MAINNET_ASSETS.some(
    (asset) => asset.address !== null && asset.address.toLowerCase() === normalized,
  );
}

/**
 * The handoff's asset table and this registry must agree. B20 tokenized stocks
 * are intentionally absent: their issuer addresses, decimals and corporate
 * action multipliers are not verified for this release.
 */
export const B20_TOKENIZED_STOCKS_STATUS =
  "Not integrated. Issuer documentation, contract addresses, decimals, corporate-action multipliers and price sources must be verified before any B20 asset is shown or traded.";
