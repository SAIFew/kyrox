import { MAX_BASKET_LEGS } from "@kyrox/core";

import { isBaseMainnetDeployment } from "@/lib/chain-env";
import { isDemoMode } from "@/lib/demo/mode";
import { DemoQuoteError, demoQuoteSymbol, executeDemoQuote } from "@/lib/demo/quote";
import { DEMO_ASSETS } from "@/lib/demo/market";
import { demoActivity, demoPortfolio, readDemoSession, writeDemoSession } from "@/lib/demo/session";
import { getLiveSnapshot, liveQuotesFor } from "@/lib/market-data/live";
import { getSession } from "@/lib/server/session";
import { prepareUserIntent } from "@/lib/server/quotes";
import { environment } from "@/lib/server/store-singleton";
import {
  clientIp,
  error,
  evaluateSameOrigin,
  json,
  rateLimit,
  requestId,
  routeError,
} from "@/lib/server/http";
import { readJsonObject } from "@/lib/server/request";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const correlationId = requestId();
  try {
    if (isBaseMainnetDeployment()) {
      return error(
        "Base Mainnet uses the reserve-vault preparation route; this legacy trade route is disabled.",
        403,
        "mainnet_read_only",
        correlationId,
      );
    }
    if (!evaluateSameOrigin(req).allowed) {
      return error("Cross-origin request rejected.", 403, "origin", correlationId);
    }
    const session = await getSession();
    if (session === null) return error("Authentication required.", 401, "auth", correlationId);
    if (!rateLimit(`basket-execute:${clientIp(req)}`, 8)) {
      return error("Too many basket requests.", 429, "rate_limited", correlationId);
    }
    const body = await readJsonObject(req);
    const raw = body["quotes"];
    if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_BASKET_LEGS) {
      return error(
        `Provide between 1 and ${MAX_BASKET_LEGS} quotes.`,
        400,
        "quotes",
        correlationId,
      );
    }
    const quotes = raw.map((entry) => {
      if (entry === null || typeof entry !== "object") throw new Error("Invalid quote reference.");
      const row = entry as Record<string, unknown>;
      if (typeof row["quoteId"] !== "string" || typeof row["quoteToken"] !== "string") {
        throw new Error("Each reference needs quoteId and quoteToken.");
      }
      return { quoteId: row["quoteId"], quoteToken: row["quoteToken"] };
    });

    if (isDemoMode()) {
      const demo = await readDemoSession();
      if (demo === null) return error("Session expired. Start again.", 401, "auth", correlationId);
      try {
        let current = demo;
        const fills = [];
        for (const quote of quotes) {
          const symbol = demoQuoteSymbol(quote.quoteToken);
          const snapshot = symbol === null ? undefined : await getLiveSnapshot(symbol);
          const result = executeDemoQuote({ session: current, ...quote, snapshot });
          current = result.session;
          fills.push(result.fill);
        }
        await writeDemoSession(current);
        const liveQuotes = await liveQuotesFor(DEMO_ASSETS.map((asset) => asset.symbol));
        return json({
          mode: "demo",
          simulated: true,
          fills,
          portfolio: demoPortfolio(current, undefined, liveQuotes),
          activity: demoActivity(current),
          message: "All legs were applied.",
        });
      } catch (err) {
        if (err instanceof DemoQuoteError)
          return error(err.message, err.status, err.code, correlationId);
        throw err;
      }
    }

    const prepared = [];
    for (const quote of quotes) {
      prepared.push(
        await prepareUserIntent(environment(), session, quote.quoteId, quote.quoteToken),
      );
    }
    return json({
      mode: "live",
      simulated: false,
      prepared,
      message:
        "Prepared unsigned intents. The wallet must sign each call; this endpoint never signs or broadcasts.",
    });
  } catch (err) {
    return routeError(err, "basket_execute_unavailable", correlationId);
  }
}
