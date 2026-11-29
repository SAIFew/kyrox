import type { Metadata } from "next";

import { MainnetView } from "../../components/mainnet-view";

export const metadata: Metadata = {
  title: "Base Mainnet read-only",
  description:
    "Read real Base Mainnet wallet balances and encode ERC-8021 builder attribution. No transaction is prepared, signed, or broadcast.",
};

export default function MainnetPage() {
  return <MainnetView />;
}
