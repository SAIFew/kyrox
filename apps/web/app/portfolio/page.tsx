import type { Metadata } from "next";

import { PortfolioView } from "../../components/portfolio-view";

export const metadata: Metadata = {
  title: "Portfolio",
  description:
    "Inspect balances, allocation, market movement, and average cost and P&L in KYROX.",
};

export default function PortfolioPage() {
  return <PortfolioView />;
}
