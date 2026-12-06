import { clientIp, error, json, rateLimit, requestId, routeError } from "@/lib/server/http";
import { readMainnetVaultStatus } from "@/lib/server/mainnet";

export const dynamic = "force-dynamic";

/**
 * Live Base Mainnet vault solvency, risk limits, and deployment readiness.
 * Read-only; never touches any signer or private key.
 */
export async function GET(req: Request) {
  const correlationId = requestId();
  try {
    if (!rateLimit(`mainnet-vault:${clientIp(req)}`, 60)) {
      return error("Too many vault status requests.", 429, "rate_limited", correlationId);
    }
    const status = await readMainnetVaultStatus();
    const response = json(status);
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (err) {
    return routeError(err, "mainnet_vault_unavailable", correlationId);
  }
}
