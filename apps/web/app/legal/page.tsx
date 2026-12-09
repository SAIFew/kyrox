import type { Metadata } from "next";
import Link from "next/link";

import { ArrowUpRight, InfoIcon, ShieldIcon } from "../../components/icons";

export const metadata: Metadata = {
  title: "Risk & terms",
  description:
    "KYROX risk and terms: market data, settlement handling, privacy, and investment risk.",
};

export default function LegalPage() {
  return (
    <div className="page-width legal-layout">
      <header className="page-head">
        <div>
          <h1>Risk &amp; terms</h1>
          <p className="page-lead">
            KYROX is a non-custodial tokenized-equity platform. Read how market data and settlement
            are handled.
          </p>
        </div>
      </header>

      <div className="callout callout-warn">
        <InfoIcon size={17} />
        <p>
          <strong>Market data is sourced from public market feeds and may be delayed.</strong> Digital
          assets are volatile. Nothing on this site is investment advice, an offer, or a solicitation.
        </p>
      </div>

      <div className="callout callout-safe">
        <ShieldIcon size={17} />
        <p>
          <strong>Base Mainnet reserve console.</strong> The separate mainnet deployment can read
          real ETH, USDC, WETH, cbBTC, AERO and VIRTUAL balances for any public address. Trade
          preparation remains disabled unless the deployed, audited, owner-approved vault gates are
          active. Market data is live; mainnet balances are read separately. See the{" "}
          <Link className="text-link" href="/mainnet">
            Base Mainnet console
          </Link>
          .
        </p>
      </div>

      <section className="panel prose-panel legal-prose">
        <h2>1. What KYROX is</h2>
        <p>
          KYROX is software for preparing and reviewing tokenized-equity transactions under
          deterministic policy. The platform demonstrates the complete interface and quote flow. The
          settlement layer, oracle publication, and indexer are not active on this host.
        </p>

        <h2>2. Market data</h2>
        <p>
          Prices, 24h changes and volume are sourced from public market feeds and may be delayed.
          Market data is informational and is not an executable quotation, net asset value, or
          recommendation.
        </p>

        <h2>3. No custody and no keys</h2>
        <p>
          KYROX does not hold private keys, seed phrases, or user funds. Wallet sign-in verifies
          ownership of an address with a signature. In a deployed environment, the wallet is the
          only transaction signer.
        </p>

        <h2>4. No investment advice</h2>
        <p>
          Nothing on this site is investment, legal, tax, or accounting advice. Nothing is an offer,
          solicitation, or recommendation to buy or sell any security, token, or financial
          instrument. Tokenized equities may be restricted in your jurisdiction.
        </p>

        <h2>5. Technical risk</h2>
        <p>
          Smart contracts, oracles, RPC providers, wallets, and browsers can fail. Sessions rely on a signed cookie and may be cleared by the browser or rotated by the operator.
          Account state is not a record of real-world ownership.
        </p>

        <h2>7. Privacy</h2>
        <p>
          KYROX collects only your public wallet address and, if an email sign-in option is added,
          an optional email address for that sign-in. We never request private keys, seed phrases,
          passports, government IDs, or other personal documents. Read the{" "}
          <Link className="text-link" href="/privacy">
            full privacy notice
          </Link>
          .
        </p>

        <h2>8. Contact</h2>
        <p>
          Follow the build and raise issues through{" "}
          <a href="https://x.com/Kyrox_io" target="_blank" rel="noopener noreferrer">
            @Kyrox_io
          </a>{" "}
          or the{" "}
          <a href="https://github.com/SAIFew/kyrox" target="_blank" rel="noopener noreferrer">
            GitHub repository
          </a>
          .
        </p>
      </section>

      <div className="legal-footer">
        <span>
          <ShieldIcon size={15} /> Non-custodial · user-held signing
        </span>
        <Link className="text-link" href="/privacy">
          Privacy notice <ArrowUpRight size={14} />
        </Link>
        <Link className="text-link" href="/status">
          System status <ArrowUpRight size={14} />
        </Link>
      </div>
    </div>
  );
}
