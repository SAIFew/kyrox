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
import { resolve } from "node:path";

import { BASE_MAINNET_CHAIN_ID, parseChainEnvironment } from "@kyrox/core";
import { evaluateMainnetWriteReadiness, loadMainnetDeploymentManifest } from "@kyrox/protocol";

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
    const payload = (await response.json()) as { result?: unknown; error?: unknown };
    if (typeof payload.result !== "string") throw new Error("RPC returned no chain id");
    return Number.parseInt(payload.result, 16);
  } finally {
    clearTimeout(timer);
  }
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

  const forbidden = ["PRIVATE_KEY", "SEED_PHRASE", "MNEMONIC", "DEPLOYER_PRIVATE_KEY"];
  const present = forbidden.filter((name) => (process.env[name] ?? "").trim().length > 0);
  checks.push({
    id: "no-signing-material",
    ok: present.length === 0,
    detail:
      present.length === 0
        ? "No private key, seed phrase, or mnemonic variable is present."
        : `Remove signing material from this project: ${present.join(", ")}.`,
  });

  const manifestPath = resolve(
    process.env["KYROX_MAINNET_MANIFEST_PATH"]?.trim() || "deployments/base-mainnet.json",
  );
  try {
    const manifest = loadMainnetDeploymentManifest(manifestPath);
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
  if (rpc.length === 0) {
    checks.push({
      id: "rpc",
      ok: false,
      detail:
        "BASE_MAINNET_RPC_URL should be a dedicated server-side provider in production (public fallbacks are only a fallback).",
    });
  } else {
    checks.push({
      id: "rpc",
      ok: rpc.startsWith("https://") || rpc.startsWith("http://"),
      detail: "BASE_MAINNET_RPC_URL is set server-side.",
    });
    try {
      const chainId = await rpcChainId(rpc);
      checks.push({
        id: "rpc-chain",
        ok: chainId === BASE_MAINNET_CHAIN_ID,
        detail:
          chainId === BASE_MAINNET_CHAIN_ID
            ? "RPC reports Base Mainnet (8453)."
            : "RPC did not report Base Mainnet.",
      });
    } catch {
      checks.push({ id: "rpc-chain", ok: false, detail: "RPC chain-id probe failed." });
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
