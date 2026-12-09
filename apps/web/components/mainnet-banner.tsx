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
          <strong>Base Mainnet release.</strong> Market data and preview balances are simulated.
          Real ETH, USDC, WETH, cbBTC, AERO and VIRTUAL balances can be read for any public address.
          Trade preparation stays disabled unless the deployed, audited, owner-approved vault gates
          are active.{" "}
          <Link className="text-link" href="/mainnet">
            Open the Mainnet console <ArrowUpRight size={12} />
          </Link>
        </p>
      </div>
    </div>
  );
}
