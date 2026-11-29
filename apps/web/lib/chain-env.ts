import {
  chainProfile,
  parseChainEnvironment,
  type ChainEnvironment,
  type ChainProfile,
} from "@kyrox/core";

/**
 * Resolve the chain this deployment presents.
 *
 * Server code reads `KYROX_CHAIN_ENV` first; client code falls back to the
 * build-time `NEXT_PUBLIC_CHAIN_ENV`. Unknown or missing values resolve to Base
 * Sepolia so a typo can never silently present a testnet build as mainnet.
 */
export function resolveChainEnvironment(): ChainEnvironment {
  return parseChainEnvironment(
    process.env["KYROX_CHAIN_ENV"] ?? process.env["NEXT_PUBLIC_CHAIN_ENV"],
  );
}

export function resolveChainProfile(): ChainProfile {
  return chainProfile(resolveChainEnvironment());
}

export function isBaseMainnetDeployment(): boolean {
  return resolveChainEnvironment() === "base-mainnet";
}
