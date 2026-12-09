import type { Metadata } from "next";

import { MarketsEnvironmentMeta } from "../../components/environment-labels";
import { MarketsExplorer } from "../../components/live-markets";
import { MarketHoursBadge } from "../../components/market-hours-badge";
import { settlementDisplayName } from "../../lib/presentation";

export const metadata: Metadata = {
  title: "Markets",
  description:
    "Explore KYROX reference markets: equity reference instruments with transparent prices, freshness, and policy-constrained quotes.",
};

export default function MarketsPage() {
  return (
    <div className="page-width page-stack">
      <header className="page-head">
        <div>
          <h1>Markets</h1>
          <p className="page-lead">
            Reference prices for tokenized equities. Inspect the price, source age and policy limits
            before preparing an order.
          </p>
          <MarketHoursBadge />
        </div>
        <MarketsEnvironmentMeta />
      </header>

      <MarketsExplorer />

      <section className="venue-facts" aria-label="How this venue works">
        <article className="venue-fact">
          <h2>Reference venue</h2>
          <p>
            Buys mint stock tokens against the published reference price; sells burn them back to
            settlement. There is no AMM, routing or hidden spread.
          </p>
        </article>
        <article className="venue-fact">
          <h2>Policy limits</h2>
          <p>
            1 {settlementDisplayName()} minimum, 1,000 maximum per order and 5,000 daily notional.
            The asset allowlist and pause state are enforced in code.
          </p>
        </article>
        <article className="venue-fact">
          <h2>Provenance</h2>
          <p>
            The source timestamp is preserved separately from observation time. A stale value stays
            stale instead of being re-dated to look fresh.
          </p>
        </article>
      </section>
    </div>
  );
}
