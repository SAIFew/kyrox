"use client";

import Link from "next/link";

import { environmentDisclosure, environmentShortLabel } from "../lib/presentation";
import { useAccount } from "./account-provider";
import { Logo } from "./logo";

export function SiteFooter() {
  const { environment } = useAccount();
  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <div className="footer-brand">
          <Logo />
          <p>
            A reference-price venue for tokenized equities on Base. Source timestamps are kept,
            quotes are deterministic, and the wallet keeps the authority.
          </p>
          <a href="https://x.com/Kyrox_io" target="_blank" rel="noopener noreferrer">
            @Kyrox_io <span aria-hidden="true">↗</span>
          </a>
        </div>
        <div className="footer-columns">
          <div>
            <p className="footer-heading">Product</p>
            <Link href="/markets">Markets</Link>
            <Link href="/portfolio">Portfolio</Link>
            <Link href="/basket">Basket</Link>
            <Link href="/rewards">Rewards</Link>
            <Link href="/assistant">Ask KYROX</Link>
            <Link href="/activity">Activity</Link>
            <Link href="/developers">Developers</Link>
            <Link href="/mainnet">Base Mainnet</Link>
          </div>
          <div>
            <p className="footer-heading">Protocol</p>
            <Link href="/status">System status</Link>
            <Link href="/developers#tools">Agent tools</Link>
            <Link href="/status#architecture">Architecture</Link>
            <Link href="/legal">Risk & terms</Link>
            <Link href="/privacy">Privacy</Link>
            <Link href="/admin">Operator dashboard</Link>
          </div>
          <div>
            <p className="footer-heading">Community</p>
            <a href="https://x.com/Kyrox_io" target="_blank" rel="noopener noreferrer">
              X / Twitter
            </a>
            <a href="https://github.com/SAIFew/kyrox" target="_blank" rel="noopener noreferrer">
              GitHub
            </a>
            <a href="/api/health">Health check</a>
          </div>
        </div>
      </div>
      <div className="footer-legal">
        <p role="status" aria-live="polite">
          <strong>{environmentShortLabel(environment)}.</strong>{" "}
          {environmentDisclosure(environment)}{" "}
          {environment?.mode === "base-mainnet"
            ? "Mainnet reads are real; market data, preview balances, and fills remain simulated, and no real asset moves."
            : environment?.mode === "demo"
              ? "Simulated assets have no real-world or cash value."
              : "Testnet assets have no real-world or cash value."}{" "}
          Nothing on this site is investment advice, an offer, or a solicitation.
        </p>
        <span>© {new Date().getFullYear()} KYROX · No real funds without owner approval</span>
      </div>
    </footer>
  );
}
