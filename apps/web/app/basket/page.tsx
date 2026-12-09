import type { Metadata } from "next";

import { BasketBuilder } from "../../components/basket-builder";

export const metadata: Metadata = {
  title: "Basket builder",
  description:
    "Build a portfolio of up to four equity reference instruments with one review. Each leg is constrained by the same policy and freshness checks.",
};

export default function BasketPage() {
  return (
    <div className="page-width page-stack">
      <header className="page-head">
        <div>
          <h1>Basket</h1>
          <p className="page-lead">
            Choose up to four equity reference instruments and a budget. Each leg is quoted
            independently and remains subject to the same policy and freshness checks.
          </p>
        </div>
      </header>
      <BasketBuilder />
    </div>
  );
}
