"use client";

import { useState } from "react";
import Link from "next/link";
import { toBaseUnits } from "@kyrox/core";

import type { QuotePayload } from "../lib/market-types";
import { api } from "../lib/api";
import { formatPrice } from "../lib/format";
import { assetDisplayName, settlementDisplayName } from "../lib/presentation";
import { resolveWalletNetwork, sendTransaction, walletErrorMessage } from "../lib/wallet";
import { useAccount } from "./account-provider";
import { CompanyLogo } from "./company-logo";
import { ArrowUpRight, InfoIcon, LayersIcon, MinusIcon, PlusIcon } from "./icons";

interface Leg {
  symbol: string;
  amount: string;
}

const SYMBOLS = ["tAAPL", "tNVDA", "tMSFT", "tGOOGL", "tAMZN", "tTSLA", "tMETA"] as const;

interface BasketResponse {
  mode: "demo" | "live";
  quotes: QuotePayload[];
  totalUsdc: string;
  executionNote: string;
  disclaimer: string;
}

interface PrepareResponse {
  intentId: string;
  to: `0x${string}`;
  data: `0x${string}`;
  value: string;
  amountIn: string;
}

export function BasketBuilder() {
  const { session, environment, openAuth, refreshAll } = useAccount();
  const [legs, setLegs] = useState<Leg[]>([{ symbol: "tAAPL", amount: "100" }]);
  const [basket, setBasket] = useState<BasketResponse | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");

  const updateLeg = (index: number, patch: Partial<Leg>) => {
    setLegs((current) => current.map((leg, i) => (i === index ? { ...leg, ...patch } : leg)));
    setBasket(null);
    setNotice("");
  };

  const quote = async () => {
    if (session === null) {
      openAuth();
      return;
    }
    setBusy("quote");
    setError("");
    setNotice("");
    try {
      const payload = await api<BasketResponse>("/api/quotes/basket", {
        method: "POST",
        body: JSON.stringify({
          legs: legs.map((leg) => ({
            symbol: leg.symbol,
            amountUsdc: toBaseUnits(leg.amount, 6).toString(),
          })),
        }),
      });
      setBasket(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not quote this basket.");
    } finally {
      setBusy("");
    }
  };

  const execute = async () => {
    if (basket === null || session === null) return;
    setBusy("execute");
    setError("");
    try {
      if (basket.mode === "demo") {
        const payload = await api<{ message: string }>("/api/trades/basket", {
          method: "POST",
          body: JSON.stringify({
            quotes: basket.quotes.map((entry) => ({
              quoteId: entry.quoteId,
              quoteToken: entry.quoteToken,
            })),
          }),
        });
        setNotice(payload.message);
      } else {
        if (environment === null) throw new Error("Environment is still loading.");
        const network = resolveWalletNetwork(environment);
        for (const entry of basket.quotes) {
          const prepared = await api<PrepareResponse>("/api/trades/prepare", {
            method: "POST",
            body: JSON.stringify({ quoteId: entry.quoteId, quoteToken: entry.quoteToken }),
          });
          try {
            const hash = await sendTransaction({
              from: session.address as `0x${string}`,
              to: prepared.to,
              data: prepared.data,
              value: prepared.value,
              network,
            });
            await api("/api/trades/submitted", {
              method: "POST",
              body: JSON.stringify({ intentId: prepared.intentId, txHash: hash }),
            });
          } catch (err) {
            throw new Error(`Leg ${entry.symbol} failed: ${walletErrorMessage(err)}`, {
              cause: err,
            });
          }
        }
        setNotice("All prepared legs were submitted by your wallet. Check activity for status.");
      }
      await refreshAll();
      setBasket(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Basket execution failed.");
    } finally {
      setBusy("");
    }
  };

  if (session === null) {
    return (
      <div className="empty-state">
        <span className="empty-icon">
          <LayersIcon size={22} />
        </span>
        <h2>Sign in to build a basket</h2>
        <p>
          A basket combines up to four equity reference legs. Each leg is still constrained by the
          same per-trade and daily limits.
        </p>
        <div className="empty-actions">
          <button className="button button-primary" onClick={openAuth}>
            Sign in <ArrowUpRight size={15} />
          </button>
          <Link className="button button-ghost" href="/markets">
            Browse markets
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="page-stack">
      {error.length > 0 && (
        <div className="callout callout-danger" role="alert">
          {error}
        </div>
      )}
      {notice.length > 0 && (
        <div className="callout callout-safe" role="status">
          {notice}
        </div>
      )}

      <div className="basket-layout">
        <div className="basket-main">
          <div className="basket-steps" aria-label="Basket workflow">
            <span className={`basket-step ${basket === null ? "is-active" : ""}`}>
              <span>1</span> Build
            </span>
            <span className={`basket-step ${basket !== null ? "is-active" : ""}`}>
              <span>2</span> Review
            </span>
            <span className="basket-step">
              <span>3</span> Sign
            </span>
          </div>
          <section className="panel">
            <div className="panel-head">
              <div>
                <h2>Basket builder</h2>
                <p className="muted small">
                  Up to four buys. Quotes are independent and expire in 30 seconds.
                </p>
              </div>
              <span className="sim-badge">Simulation</span>
            </div>

            {legs.map((leg, index) => (
              <div className="basket-leg" key={`${leg.symbol}-${index}`}>
                <label className="field">
                  <span className="field-label">
                    <span>Asset</span>
                  </span>
                  <div className="basket-asset-select">
                    <CompanyLogo symbol={leg.symbol} size={28} decorative />
                    <select
                      name={`basket-asset-${index}`}
                      value={leg.symbol}
                      onChange={(event) => updateLeg(index, { symbol: event.target.value })}
                    >
                      {SYMBOLS.map((symbol) => (
                        <option key={symbol} value={symbol}>
                          {assetDisplayName(symbol)} ({symbol})
                        </option>
                      ))}
                    </select>
                  </div>
                </label>
                <label className="field">
                  <span className="field-label">
                    <span>Amount</span>
                    <span className="muted small">{settlementDisplayName()}</span>
                  </span>
                  <input
                    inputMode="decimal"
                    name={`basket-amount-${index}`}
                    autoComplete="off"
                    value={leg.amount}
                    onChange={(event) => updateLeg(index, { amount: event.target.value })}
                    placeholder="100"
                  />
                </label>
                <button
                  type="button"
                  className="button button-ghost button-small"
                  onClick={() => {
                    setLegs((current) => current.filter((_, i) => i !== index));
                    setBasket(null);
                  }}
                  disabled={legs.length === 1}
                  aria-label="Remove leg"
                >
                  <MinusIcon size={14} />
                </button>
              </div>
            ))}

            <div className="page-head-actions">
              <button
                type="button"
                className="button button-ghost button-small"
                onClick={() =>
                  setLegs((current) =>
                    current.length >= 4
                      ? current
                      : [...current, { symbol: "tNVDA", amount: "100" }],
                  )
                }
                disabled={legs.length >= 4}
              >
                <PlusIcon size={14} /> Add leg
              </button>
              <button
                type="button"
                className="button button-primary"
                onClick={() => void quote()}
                disabled={busy !== "" || legs.some((leg) => Number(leg.amount) <= 0)}
              >
                {busy === "quote" ? "Quoting…" : "Get basket quote"}
              </button>
            </div>
          </section>

          {basket !== null && (
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>
                    Review {basket.quotes.length} {basket.quotes.length === 1 ? "leg" : "legs"}
                  </h2>
                  <p className="muted small">
                    Total {Number(basket.totalUsdc) / 1_000_000} {settlementDisplayName()} ·{" "}
                    {basket.executionNote}
                  </p>
                </div>
              </div>
              <div className="status-table">
                {basket.quotes.map((entry) => (
                  <div className="status-row" key={entry.quoteId}>
                    <div className="status-row-main">
                      <strong className="basket-review-asset">
                        <CompanyLogo symbol={entry.symbol} size={20} decorative />
                        {assetDisplayName(entry.symbol)}
                      </strong>
                      <span>
                        Pay {entry.amountInLabel} {settlementDisplayName()} · receive ≈{" "}
                        {entry.amountOutLabel} shares
                      </span>
                    </div>
                    <span className="muted small">
                      {formatPrice(entry.priceUsdc)} {settlementDisplayName()}
                    </span>
                  </div>
                ))}
              </div>
              <div className="page-head-actions">
                <button
                  className="button button-primary"
                  type="button"
                  onClick={() => void execute()}
                  disabled={busy !== ""}
                >
                  {busy === "execute"
                    ? "Executing…"
                    : basket.mode === "demo"
                      ? "Execute in preview"
                      : "Prepare and sign each leg"}
                </button>
              </div>
              <p className="muted small">{basket.disclaimer}</p>
            </section>
          )}
        </div>

        <aside className="basket-aside">
          <section className="panel">
            <h2>Basket rules</h2>
            <ul className="check-list">
              <li>Each leg is quoted independently against its reference price.</li>
              <li>Quotes expire after 30 seconds and are recomputed at preparation.</li>
              <li>The same per-order and daily notional limits apply to every leg.</li>
              <li>A stale price blocks the leg instead of estimating an output.</li>
            </ul>
          </section>
          <div className="callout callout-warn">
            <InfoIcon size={15} />
            <p>
              Basket quotes are not a single atomic order. In this environment, each leg is prepared
              and signed separately by your wallet.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
