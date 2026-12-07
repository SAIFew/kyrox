/**
 * Base Mainnet read-only readiness check.
 *
 * Verifies configuration only. It never signs, estimates gas, or broadcasts.
 * Run before creating or promoting the mainnet Vercel project:
 *
 *   MAINNET_READS_ENABLED=true \
 *   BASE_MAINNET_RPC_URL=https://... \
 *   pnpm mainnet:check
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { BASE_MAINNET_CHAIN_ID, parseChainEnvironment } from "@kyrox/core";
import {
  AGGREGATOR_V3_ABI,
  BASE_MAINNET_USDC_ADDRESS,
  ERC20_APPROVE_ABI,
  KYROX_MAINNET_VAULT_ABI,
  MAINNET_DEFAULT_ADMIN_ROLE,
  evaluateMainnetWriteReadiness,
  loadMainnetDeploymentManifest,
  type MainnetVaultManifest,
} from "@kyrox/protocol";
import { createPublicClient, getAddress, http } from "viem";
import { base } from "viem/chains";

interface Check {
  readonly id: string;
  readonly ok: boolean;
  readonly detail: string;
}

function flag(name: string, fallback: boolean): boolean {
  const raw = process.env[name]?.trim().toLowerCase();
  if (raw === undefined || raw.length === 0) return fallback;
  if (["1", "true", "yes"].includes(raw)) return true;
  if (["0", "false", "no"].includes(raw)) return false;
  throw new Error(`${name} must be true/false or 1/0.`);
}

async function rpcChainId(url: string): Promise<number> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = (await response.json()) as { id?: unknown; result?: unknown };
    if (
      payload.id !== 1 ||
      typeof payload.result !== "string" ||
      !/^0x[0-9a-fA-F]+$/.test(payload.result)
    ) {
      throw new Error("RPC returned an invalid chain-id response");
    }
    return Number.parseInt(payload.result, 16);
  } finally {
    clearTimeout(timer);
  }
}

function assertRpcUrl(url: string): void {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("RPC URLs must use HTTP(S).");
  }
  const loopback =
    parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost" || parsed.hostname === "::1";
  if (parsed.protocol !== "https:" && !loopback) {
    throw new Error("RPC URLs must use HTTPS outside loopback development.");
  }
  if (parsed.username !== "" || parsed.password !== "") {
    throw new Error("RPC credentials must not be embedded in the URL.");
  }
}

function sameAddress(a: string, b: string): boolean {
  return getAddress(a) === getAddress(b);
}

async function verifyVaultOnChain(manifest: MainnetVaultManifest, rpc: string): Promise<string[]> {
  const reasons: string[] = [];
  const vault = manifest.contracts.vault;
  const usdc = manifest.contracts.usdc;
  const sequencer = manifest.contracts.sequencerUptimeFeed;
  const adminSafe = manifest.contracts.adminSafe;
  if (!vault || !usdc || !sequencer || !adminSafe) {
    return ["Manifest contracts are incomplete."];
  }

  const client = createPublicClient({
    chain: base,
    transport: http(rpc, { timeout: 8_000, retryCount: 0 }),
  });
  const blockNumber = await client.getBlockNumber();

  for (const [label, address] of Object.entries({ vault, usdc, sequencer, adminSafe })) {
    const code = await client.getCode({ address, blockNumber });
    if (code === undefined || code === "0x") reasons.push(`${label} has no deployed bytecode.`);
  }

  const [vaultUsdc, vaultSequencer, paused, adminRole] = await Promise.all([
    client.readContract({
      address: vault,
      abi: KYROX_MAINNET_VAULT_ABI,
      functionName: "usdc",
      blockNumber,
    }),
    client.readContract({
      address: vault,
      abi: KYROX_MAINNET_VAULT_ABI,
      functionName: "sequencerUptimeFeed",
      blockNumber,
    }),
    client.readContract({
      address: vault,
      abi: KYROX_MAINNET_VAULT_ABI,
      functionName: "paused",
      blockNumber,
    }),
    client.readContract({
      address: vault,
      abi: KYROX_MAINNET_VAULT_ABI,
      functionName: "hasRole",
      args: [MAINNET_DEFAULT_ADMIN_ROLE, adminSafe],
      blockNumber,
    }),
  ]);

  if (!sameAddress(vaultUsdc, BASE_MAINNET_USDC_ADDRESS)) {
    reasons.push("Vault settlement token is not canonical Base Mainnet USDC.");
  }
  if (!sameAddress(vaultUsdc, usdc)) reasons.push("Vault USDC does not match the manifest.");
  if (!sameAddress(vaultSequencer, sequencer)) {
    reasons.push("Vault sequencer feed does not match the manifest.");
  }
  if (!adminRole) reasons.push("Manifest adminSafe does not hold DEFAULT_ADMIN_ROLE on the vault.");
  if (paused) reasons.push("Vault is paused.");

  for (const [symbol, asset] of Object.entries(manifest.assets)) {
    if (!asset.verified) continue;
    const config = await client.readContract({
      address: vault,
      abi: KYROX_MAINNET_VAULT_ABI,
      functionName: "assetConfig",
      args: [asset.address],
      blockNumber,
    });
    if (!config[0]) {
      reasons.push(`${symbol} is not listed on the vault.`);
      continue;
    }
    if (!sameAddress(config[5], asset.feedAddress)) {
      reasons.push(`${symbol} feed does not match the manifest.`);
    }
    if (config[2] !== asset.decimals) {
      reasons.push(`${symbol} token decimals do not match the manifest.`);
    }
    const [tokenDecimals, feedDecimals] = await Promise.all([
      client.readContract({
        address: asset.address,
        abi: ERC20_APPROVE_ABI,
        functionName: "decimals",
        blockNumber,
      }),
      client.readContract({
        address: asset.feedAddress,
        abi: AGGREGATOR_V3_ABI,
        functionName: "decimals",
        blockNumber,
      }),
    ]);
    if (tokenDecimals !== asset.decimals) {
      reasons.push(`${symbol} on-chain token decimals do not match the manifest.`);
    }
    if (feedDecimals !== 8) reasons.push(`${symbol} feed does not report 8 decimals.`);
  }

  return reasons;
}

function verifyAuditArtifact(manifest: MainnetVaultManifest): string[] {
  const path = process.env["KYROX_MAINNET_AUDIT_REPORT_PATH"]?.trim();
  if (!path) {
    return ["KYROX_MAINNET_AUDIT_REPORT_PATH is required before enabling mainnet writes."];
  }
  try {
    const digest = createHash("sha256")
      .update(readFileSync(resolve(path)))
      .digest("hex");
    if (digest !== manifest.ownerApproval?.auditReportSha256.toLowerCase()) {
      return ["Audit report SHA-256 does not match ownerApproval.auditReportSha256."];
    }
    return [];
  } catch {
    return ["Audit report could not be read."];
  }
}

function verifyDeploymentConfig(manifest: MainnetVaultManifest): string[] {
  const reasons: string[] = [];
  try {
    const raw = JSON.parse(
      readFileSync(resolve("packages/contracts/config/base-mainnet.json"), "utf8"),
    ) as Record<string, unknown>;
    if (typeof raw["admin"] !== "string" || raw["admin"] === "0x" + "0".repeat(40)) {
      reasons.push("Deployment config admin is still a placeholder.");
    } else if (
      !manifest.contracts.adminSafe ||
      !sameAddress(raw["admin"], manifest.contracts.adminSafe)
    ) {
      reasons.push("Deployment config admin does not match the manifest Safe.");
    }
    if (typeof raw["usdc"] !== "string" || !sameAddress(raw["usdc"], BASE_MAINNET_USDC_ADDRESS)) {
      reasons.push("Deployment config USDC is not canonical.");
    }
    if (
      typeof raw["sequencerUptimeFeed"] !== "string" ||
      !manifest.contracts.sequencerUptimeFeed ||
      !sameAddress(raw["sequencerUptimeFeed"], manifest.contracts.sequencerUptimeFeed)
    ) {
      reasons.push("Deployment config sequencer feed does not match the manifest.");
    }
    for (const role of ["guardian", "reserveManager"] as const) {
      const value = raw[role];
      if (typeof value !== "string" || value === "0x" + "0".repeat(40)) {
        reasons.push(`Deployment config ${role} is still a placeholder.`);
      }
    }
    const assets = Array.isArray(raw["assets"]) ? (raw["assets"] as Record<string, unknown>[]) : [];
    for (const [symbol, asset] of Object.entries(manifest.assets)) {
      const config = assets.find((candidate) => candidate["symbol"] === symbol);
      if (!config || typeof config["feed"] !== "string") {
        reasons.push(`Deployment config is missing ${symbol}.`);
      } else if (!sameAddress(config["feed"], asset.feedAddress)) {
        reasons.push(`Deployment config feed for ${symbol} does not match the manifest.`);
      }
    }
  } catch {
    reasons.push("Deployment config could not be read or parsed.");
  }
  return reasons;
}

async function main(): Promise<void> {
  const checks: Check[] = [];
  const chain = parseChainEnvironment(process.env["KYROX_CHAIN_ENV"]);
  checks.push({
    id: "chain",
    ok: chain === "base-mainnet",
    detail: `KYROX_CHAIN_ENV resolved to ${chain}.`,
  });
  checks.push({
    id: "public-chain",
    ok: parseChainEnvironment(process.env["NEXT_PUBLIC_CHAIN_ENV"]) === "base-mainnet",
    detail: "NEXT_PUBLIC_CHAIN_ENV must be base-mainnet for the mainnet project.",
  });
  const wantsWrites = flag("MAINNET_WRITES_ENABLED", false);
  checks.push({
    id: "reads",
    ok: flag("MAINNET_READS_ENABLED", false) === true,
    detail: "MAINNET_READS_ENABLED should be true for the Base Mainnet surface.",
  });
  checks.push({
    id: "builder-proof",
    ok: flag("BUILDER_PROOF_ENABLED", false) === false,
    detail: "BUILDER_PROOF_ENABLED must stay false until an approved proof workflow exists.",
  });

  const forbidden = /(PRIVATE_KEY|SEED_PHRASE|MNEMONIC|SIGNING_KEY|SECRET_KEY)/i;
  const present = Object.keys(process.env).filter(
    (name) => forbidden.test(name) && (process.env[name] ?? "").trim().length > 0,
  );
  checks.push({
    id: "no-signing-material",
    ok: present.length === 0,
    detail:
      present.length === 0
        ? "No private key, seed phrase, signing key, or mnemonic variable is present."
        : `Remove signing material from this project: ${present.join(", ")}.`,
  });

  const manifestPath = resolve(
    process.env["KYROX_MAINNET_MANIFEST_PATH"]?.trim() || "deployments/base-mainnet.json",
  );
  let manifest: MainnetVaultManifest | undefined;
  try {
    manifest = loadMainnetDeploymentManifest(manifestPath);
    if (wantsWrites) {
      const readiness = evaluateMainnetWriteReadiness(manifest);
      checks.push({
        id: "writes-gate",
        ok: readiness.ready,
        detail: readiness.ready
          ? "Manifest is deployed, verified, and carries ownerApproval (ADR-0013)."
          : `MAINNET_WRITES_ENABLED=true blocked: ${readiness.reasons.join(" ")}`,
      });
    } else {
      checks.push({
        id: "manifest",
        ok:
          manifest.chainId === BASE_MAINNET_CHAIN_ID &&
          manifest.status === "read-only" &&
          manifest.writesEnabled === false &&
          manifest.signerConfigured === false,
        detail: "deployments/base-mainnet.json must be chain 8453, read-only, with no signer.",
      });
    }
  } catch (err) {
    checks.push({
      id: "manifest",
      ok: false,
      detail: err instanceof Error ? err.message : "deployments/base-mainnet.json is invalid.",
    });
  }

  const rpc = process.env["BASE_MAINNET_RPC_URL"]?.trim() ?? "";
  const fallbackUrls = (process.env["BASE_MAINNET_RPC_FALLBACKS"] ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter((value) => value.length > 0);
  let rpcUsable = false;
  if (rpc.length === 0) {
    checks.push({
      id: "rpc",
      ok: false,
      detail:
        "BASE_MAINNET_RPC_URL should be a dedicated server-side provider in production (public fallbacks are only a fallback).",
    });
  } else {
    try {
      assertRpcUrl(rpc);
      checks.push({
        id: "rpc",
        ok: true,
        detail: "BASE_MAINNET_RPC_URL is set server-side with a supported URL.",
      });
    } catch {
      checks.push({ id: "rpc", ok: false, detail: "BASE_MAINNET_RPC_URL is not a safe URL." });
    }
    try {
      const chainId = await rpcChainId(rpc);
      rpcUsable = chainId === BASE_MAINNET_CHAIN_ID;
      checks.push({
        id: "rpc-chain",
        ok: rpcUsable,
        detail: rpcUsable ? "RPC reports Base Mainnet (8453)." : "RPC did not report Base Mainnet.",
      });
    } catch {
      checks.push({ id: "rpc-chain", ok: false, detail: "RPC chain-id probe failed." });
    }
  }

  for (const [index, url] of fallbackUrls.entries()) {
    try {
      assertRpcUrl(url);
      const chainId = await rpcChainId(url);
      checks.push({
        id: `rpc-fallback-${index + 1}`,
        ok: chainId === BASE_MAINNET_CHAIN_ID,
        detail:
          chainId === BASE_MAINNET_CHAIN_ID
            ? "Fallback RPC reports Base Mainnet (8453)."
            : "Fallback RPC did not report Base Mainnet.",
      });
    } catch {
      checks.push({
        id: `rpc-fallback-${index + 1}`,
        ok: false,
        detail: "Fallback RPC is not a safe/reachable Base Mainnet endpoint.",
      });
    }
  }

  if (wantsWrites && manifest && evaluateMainnetWriteReadiness(manifest).ready) {
    const auditReasons = verifyAuditArtifact(manifest);
    checks.push({
      id: "audit-artifact",
      ok: auditReasons.length === 0,
      detail:
        auditReasons.length === 0
          ? "Audit report hash matches owner approval."
          : auditReasons.join(" "),
    });
    const configReasons = verifyDeploymentConfig(manifest);
    checks.push({
      id: "deployment-config",
      ok: configReasons.length === 0,
      detail:
        configReasons.length === 0
          ? "Approved deployment config matches the manifest."
          : configReasons.join(" "),
    });
    if (rpcUsable) {
      try {
        const onChainReasons = await verifyVaultOnChain(manifest, rpc);
        checks.push({
          id: "on-chain-vault",
          ok: onChainReasons.length === 0,
          detail:
            onChainReasons.length === 0
              ? "Vault, Safe, assets, feeds, and roles match the manifest on chain."
              : onChainReasons.join(" "),
        });
      } catch {
        checks.push({
          id: "on-chain-vault",
          ok: false,
          detail: "On-chain vault verification failed.",
        });
      }
    } else {
      checks.push({
        id: "on-chain-vault",
        ok: false,
        detail: "A chain-verified Base Mainnet RPC is required for on-chain readiness.",
      });
    }
  }

  const failed = checks.filter((check) => !check.ok);
  process.stdout.write(
    `${JSON.stringify(
      {
        ok: failed.length === 0,
        chainId: BASE_MAINNET_CHAIN_ID,
        mode: wantsWrites ? "reserve-vault-writes" : "read-only",
        checks,
      },
      null,
      2,
    )}\n`,
  );
  if (failed.length > 0) process.exitCode = 1;
}

main().catch((error: unknown) => {
  process.stderr.write(
    `${JSON.stringify({ ok: false, error: error instanceof Error ? error.message : "failed" })}\n`,
  );
  process.exitCode = 1;
});
