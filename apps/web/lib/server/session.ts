import { cookies } from "next/headers";

import type { EnvironmentInfo, SessionPayload } from "../market-types.js";
import { resolveChainProfile } from "../chain-env.js";
import { isDemoMode, readDemoSession } from "../demo/session.js";
import { AuthError, requireSession } from "./auth.js";
import { loadEnvironment, type RuntimeEnvironment } from "./env.js";
import { mainnetReadsEnabled, assertMainnetWriteConfiguration } from "./mainnet.js";
import { authStore } from "./store-singleton.js";

const PUBLIC_BASE_SEPOLIA_RPC_URL = "https://sepolia.base.org";

function publicLocalRpcUrl(rpcUrl: string): string {
  const parsed = new URL(rpcUrl);
  if (parsed.username.length === 0 && parsed.password.length === 0 && parsed.search === "") {
    return rpcUrl;
  }
  parsed.username = "";
  parsed.password = "";
  parsed.search = "";
  parsed.hash = "";
  return parsed.toString();
}

export interface AppSession {
  readonly address: `0x${string}`;
  readonly expiresAt: number;
  readonly demo: boolean;
}

function toAppSession(input: {
  address: string;
  expiresAt: Date | number;
  demo: boolean;
}): AppSession {
  const expiresAt =
    input.expiresAt instanceof Date
      ? Math.floor(input.expiresAt.getTime() / 1_000)
      : input.expiresAt;
  return { address: input.address as `0x${string}`, expiresAt, demo: input.demo };
}

/**
 * Single session accessor for both persistence modes.
 *
 * Demo sessions are authenticated, HMAC-sealed cookies. Live sessions are the
 * existing database-backed sessions; this helper never creates a database
 * connection while the app runs in preview mode. Dependency failures are not
 * disguised as an unauthenticated session.
 */
export async function getSession(): Promise<AppSession | null> {
  if (isDemoMode()) {
    const demo = await readDemoSession();
    return demo === null ? null : toAppSession(demo);
  }
  try {
    const store = authStore();
    const storeCookies = await cookies();
    const session = await requireSession(store, storeCookies.get("kyrox_session")?.value);
    if (session === null) return null;
    return toAppSession({ address: session.address, expiresAt: session.expiresAt, demo: false });
  } catch (err) {
    if (err instanceof AuthError && err.code === "SESSION_EXPIRED") return null;
    throw err;
  }
}

export function toSessionPayload(session: AppSession | null): SessionPayload | null {
  if (session === null) return null;
  return {
    address: session.address,
    expiresAt: session.expiresAt,
    demo: session.demo,
  };
}

/**
 * Describe the validated runtime, not raw environment defaults. Wallet RPC
 * metadata is always public: server-side credential-bearing RPC URLs are never
 * returned to the browser.
 */
export function environmentInfo(env?: RuntimeEnvironment): EnvironmentInfo {
  assertMainnetWriteConfiguration();
  const walletConnect = Boolean(process.env["NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID"]?.trim());
  const chain = resolveChainProfile();
  const mainnet = chain.environment === "base-mainnet";

  if (isDemoMode()) {
    return {
      mode: mainnet ? "base-mainnet" : "demo",
      simulated: true,
      chainId: chain.chainId,
      chainName: chain.name,
      walletRpcUrl: chain.publicRpcUrl,
      walletNetworkName: chain.name,
      contracts: "not-deployed",
      pricePublication: "simulated",
      appVersion: mainnet ? "mainnet-readonly-1.0" : "preview-1.0",
      walletConnect,
      readOnly: mainnet,
      mainnetReads: mainnet && mainnetReadsEnabled(),
    };
  }

  const resolved = env ?? loadEnvironment();
  const local = resolved.mode === "local-anvil";
  const walletNetworkName = local ? "Base Sepolia (local Anvil)" : chain.name;
  return {
    mode: resolved.mode,
    simulated: local,
    chainId: resolved.manifest.chainId,
    chainName: walletNetworkName,
    walletRpcUrl: local ? publicLocalRpcUrl(resolved.rpcUrl) : PUBLIC_BASE_SEPOLIA_RPC_URL,
    walletNetworkName,
    contracts: local ? "local" : "deployed",
    pricePublication: Object.keys(resolved.manifest.assets).length > 0 ? "configured" : "simulated",
    appVersion: "preview-1.0",
    walletConnect,
    readOnly: false,
    mainnetReads: false,
  };
}
