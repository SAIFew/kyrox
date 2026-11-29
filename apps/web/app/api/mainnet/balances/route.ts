import { clientIp, error, json, rateLimit, requestId, routeError } from "@/lib/server/http";
import {
  MainnetInputError,
  MainnetReadsDisabledError,
  readMainnetBalances,
} from "@/lib/server/mainnet";

export const dynamic = "force-dynamic";

/**
 * Read-only Base Mainnet balances for a public address.
 *
 * No authentication, wallet connection, signature, gas estimate, or broadcast
 * is involved. Reads are rate-limited and never echo the RPC URL.
 */
export async function GET(req: Request) {
  const correlationId = requestId();
  try {
    const url = new URL(req.url);
    const address = url.searchParams.get("address")?.trim() ?? "";
    if (address.length === 0) {
      return error(
        "An address query parameter is required.",
        400,
        "invalid_address",
        correlationId,
      );
    }
    if (!rateLimit(`mainnet-balances:${address.toLowerCase()}`, 30)) {
      return error(
        "Too many balance requests. Try again shortly.",
        429,
        "rate_limited",
        correlationId,
      );
    }
    if (!rateLimit(`mainnet-balances-ip:${clientIp(req)}`, 60)) {
      return error(
        "Too many balance requests. Try again shortly.",
        429,
        "rate_limited",
        correlationId,
      );
    }
    const result = await readMainnetBalances(address);
    const response = json(result);
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (err) {
    if (err instanceof MainnetReadsDisabledError) {
      return error(err.message, 503, "mainnet_reads_disabled", correlationId);
    }
    if (err instanceof MainnetInputError) {
      return error(err.message, 400, "invalid_address", correlationId);
    }
    return routeError(err, "mainnet_balances_unavailable", correlationId);
  }
}
