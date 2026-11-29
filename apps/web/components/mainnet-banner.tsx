"use client";

import Link from "next/link";

import { useAccount } from "./account-provider";
import { ArrowUpRight, ShieldIcon } from "./icons";

/**
 * Shown only on the Base Mainnet read-only deployment. It makes the production
 * boundary visible on the landing page instead of hiding it in documentation.
 */
export function MainnetBanner() {
  const { environment } = useAccount();
  if (environment?.mode !== "base-mainnet") return null;

  return (
    <div className="page-width">
      <div className="callout callout-safe mainnet-home-banner" role="status">
        <ShieldIcon size={17} />
        <p>
          <strong>Base Mainnet · read-only release.</strong> Market data and demo balances are
          simulated. Real ETH, USDC, WETH, cbBTC, AERO and VIRTUAL balances can be read for any
          public address, and no transaction is ever prepared or broadcast.{" "}
          <Link className="text-link" href="/mainnet">
            Open the read-only console <ArrowUpRight size={12} />
          </Link>
        </p>
      </div>
    </div>
  );
}
