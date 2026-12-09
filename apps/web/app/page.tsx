import Link from "next/link";

import { HomeMarketWorkspace } from "../components/live-markets";
import { HomeEnvironmentFacts } from "../components/environment-labels";
import { MainnetBanner } from "../components/mainnet-banner";
import { ArrowRight, ArrowUpRight, CodeIcon } from "../components/icons";

const FLOW = [
  {
    step: "01",
    title: "Read the reference",
    body: "Each instrument shows its published price, source age and simulation state.",
  },
  {
    step: "02",
    title: "Prepare a quote",
    body: "Integer arithmetic, floor rounding, slippage bounds and size limits are checked before a quote is returned.",
  },
  {
    step: "03",
    title: "Review the boundary",
    body: "The destination, amount, minimum received and expiry are shown before your wallet is involved.",
  },
  {
    step: "04",
    title: "Sign in your wallet",
    body: "Your wallet is the only signer. The environment determines whether settlement is simulated or on-chain.",
  },
] as const;

export default function HomePage() {
  return (
    <>
      <MainnetBanner />
      <div className="page-width page-stack">
        <header className="home-intro">
          <div>
            <h1>Reference prices for tokenized equities.</h1>
            <p>
              Inspect reference prices, source timestamps and quote limits before preparing a wallet
              transaction.
            </p>
            <div className="home-actions">
              <Link className="button button-primary button-large" href="/markets">
                Browse markets <ArrowRight size={15} />
              </Link>
              <Link className="button button-ghost button-large" href="/developers">
                Developer docs
              </Link>
            </div>
          </div>
        </header>

        <HomeMarketWorkspace />

        <section className="home-flow-section" aria-labelledby="flow-title">
          <h2 className="home-section-title" id="flow-title">
            How a quote works
          </h2>
          <div className="home-flow">
            {FLOW.map((item) => (
              <article className="home-flow-step" key={item.step}>
                <span>{item.step}</span>
                <h3>{item.title}</h3>
                <p>{item.body}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="home-agent" aria-labelledby="agent-title">
          <div>
            <h2 id="agent-title">A read-only bridge for agents.</h2>
            <p>
              The MCP endpoint exposes markets, history and quote previews. It has no signing,
              transfer or arbitrary-calldata tool.
            </p>
            <div className="home-actions">
              <Link className="button button-primary" href="/developers">
                <CodeIcon size={14} /> Read the docs
              </Link>
              <a
                className="button button-ghost"
                href="/api/mcp"
                target="_blank"
                rel="noopener noreferrer"
              >
                Inspect endpoint <ArrowUpRight size={13} />
              </a>
            </div>
          </div>
          <div className="code-block">
            <div className="output-head">
              <span>tools/list</span>
              <span>read-only</span>
            </div>
            <pre>
              <code>{`{
  "jsonrpc": "2.0",
  "id": 1,
  "result": {
    "tools": [
      { "name": "kyrox_list_markets" },
      { "name": "kyrox_get_market" },
      { "name": "kyrox_preview_quote" },
      { "name": "kyrox_get_protocol_status" }
    ]
  }
}

// boundary
{ "canSign": false,
  "canSend": false,
  "canTransfer": false }`}</code>
            </pre>
          </div>
        </section>

        <section aria-label="Current environment">
          <HomeEnvironmentFacts />
          <div className="home-actions">
            <Link className="text-link" href="/status">
              Open system status <ArrowUpRight size={13} />
            </Link>
          </div>
          <p className="muted small home-disclaimer">
            Test tokens. No real value. Not real shares. Not investment advice.
          </p>
        </section>
      </div>
    </>
  );
}
