import type { Metadata } from "next";

import { MainnetView } from "../../components/mainnet-view";

export const metadata: Metadata = {
  title: "Base Mainnet reserve console",
  description:
    "Read real Base Mainnet balances and reserve-vault state. Trade writes remain gated by deployment, audit, on-chain preflight, and explicit owner approval.",
};

export default function MainnetPage() {
  return <MainnetView />;
}
