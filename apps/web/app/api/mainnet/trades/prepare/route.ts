import {
  clientIp,
  error,
  evaluateSameOrigin,
  json,
  rateLimit,
  requestId,
  routeError,
} from "@/lib/server/http";
import {
  MainnetInputError,
  MainnetTradeUnavailableError,
  MainnetWriteBlockedError,
  assertMainnetVaultWritesAllowed,
  prepareMainnetVaultTrade,
} from "@/lib/server/mainnet";
import { readJsonObject, stringField } from "@/lib/server/request";

export const dynamic = "force-dynamic";

/**
 * Build unsigned `approve` + `buy`/`sell` calldata for `KyroxMainnetVault`.
 *
 * Fails closed (`403 mainnet_read_only`) unless `MAINNET_WRITES_ENABLED=true`
 * and `deployments/base-mainnet.json` is deployed, verified, and carries owner
 * approval (ADR-0013). The server never signs or broadcasts transactions.
 */
export async function POST(req: Request) {
  const correlationId = requestId();
  try {
    assertMainnetVaultWritesAllowed();
    if (!evaluateSameOrigin(req).allowed) {
      return error("Cross-origin request rejected.", 403, "origin", correlationId);
    }
    if (!rateLimit(`mainnet-prepare:${clientIp(req)}`, 20)) {
      return error("Too many preparation requests.", 429, "rate_limited", correlationId);
    }
    const body = await readJsonObject(req);
    const sideRaw = stringField(body, "side", { maximumLength: 8 });
    if (sideRaw !== "buy" && sideRaw !== "sell") {
      return error('side must be "buy" or "sell".', 400, "invalid_side", correlationId);
    }
    const symbol = stringField(body, "symbol", { maximumLength: 16 });
    const amountIn = stringField(body, "amountIn", { maximumLength: 78 });
    const slippageRaw = body["slippageBps"];
    if (slippageRaw !== undefined && typeof slippageRaw !== "number") {
      return error("slippageBps must be a number.", 400, "invalid_slippage", correlationId);
    }
    const deadlineRaw = body["deadlineSeconds"];
    if (deadlineRaw !== undefined && typeof deadlineRaw !== "number") {
      return error("deadlineSeconds must be a number.", 400, "invalid_deadline", correlationId);
    }
    const slippageBps = slippageRaw ?? 50;
    const deadlineSeconds = deadlineRaw ?? 300;

    const prepared = await prepareMainnetVaultTrade({
      side: sideRaw,
      symbol,
      amountIn,
      slippageBps,
      deadlineSeconds,
    });
    const response = json(prepared);
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (err) {
    if (err instanceof MainnetWriteBlockedError) {
      return error(err.message, 403, err.code, correlationId);
    }
    if (err instanceof MainnetTradeUnavailableError) {
      return error(err.message, 409, err.code, correlationId);
    }
    if (err instanceof MainnetInputError) {
      return error(err.message, 400, err.code, correlationId);
    }
    return routeError(err, "mainnet_prepare_unavailable", correlationId);
  }
}
