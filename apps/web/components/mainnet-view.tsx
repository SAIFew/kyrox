"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { isAddress } from "viem";

import { BuilderAttributionError, decodeSuffix, encodeSuffix } from "@kyrox/protocol/erc8021";

import { api } from "../lib/api";
import { formatNumber, shortAddress } from "../lib/format";
import {
  environmentDisclosure,
  environmentShortLabel,
  isReadOnlyEnvironment,
} from "../lib/presentation";
import { BASE_MAINNET_EXPLORER } from "../lib/wallet";
import { useAccount } from "./account-provider";
import {
  ArrowUpRight,
  CheckIcon,
  CodeIcon,
  CopyIcon,
  InfoIcon,
  LockIcon,
  RefreshIcon,
  ShieldIcon,
  WalletIcon,
} from "./icons";

interface MainnetBalance {
  readonly symbol: string;
  readonly name: string;
  readonly address: string | null;
  readonly kind: "native" | "erc20";
  readonly decimals: number;
  readonly raw: string;
  readonly formatted: string;
  readonly valuation: "none" | "usd-stable";
  readonly stableUsdValue: string | null;
}

interface MainnetBalancesResponse {
  readonly chainId: number;
  readonly chainName: string;
  readonly address: string;
  readonly blockNumber: string;
  readonly asOf: string;
  readonly balances: readonly MainnetBalance[];
  readonly warnings: readonly string[];
  readonly rpcMode: "configured" | "public-fallback";
}

interface MainnetVaultStatusResponse {
  readonly chainId: number;
  readonly deployed: boolean;
  readonly writesActive: boolean;
  readonly vaultAddress: string | null;
  readonly usdcAddress: string;
  readonly blockNumber: string | null;
  readonly readinessReasons: readonly string[];
  readonly paused: boolean | null;
  readonly solvency: {
    readonly reserveUsdc: string;
    readonly liabilitiesUsdc: string;
    readonly requiredReserveUsdc: string;
    readonly excessUsdc: string;
    readonly solvent: boolean;
  } | null;
  readonly riskParams: {
    readonly spreadBps: number;
    readonly collateralRatioBps: number;
    readonly maxTradeUsdc: string;
    readonly dailyLimitUsdc: string;
  } | null;
  readonly asOf: string;
}

const DOCUMENTED_VECTOR = "bc_c4zqoeov";
const DOCUMENTED_SUFFIX = "62635f63347a716f656f760b0080218021802180218021802180218021";

function readableAmount(value: string, decimals: number): string {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return value;
  return formatNumber(numeric, { min: 0, max: Math.min(decimals, 6) });
}

export function MainnetView() {
  const { environment, session, wallet } = useAccount();
  const [address, setAddress] = useState("");
  const [result, setResult] = useState<MainnetBalancesResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [builderCode, setBuilderCode] = useState(DOCUMENTED_VECTOR);
  const [copied, setCopied] = useState("");
  const [vaultStatus, setVaultStatus] = useState<MainnetVaultStatusResponse | null>(null);
  const [vaultStatusError, setVaultStatusError] = useState("");

  const suggestedAddress = session?.address ?? wallet?.address ?? "";

  useEffect(() => {
    if (address.length === 0 && suggestedAddress.length > 0) setAddress(suggestedAddress);
  }, [address, suggestedAddress]);

  useEffect(() => {
    let active = true;
    void api<MainnetVaultStatusResponse>("/api/mainnet/vault")
      .then((data) => {
        if (active) {
          setVaultStatus(data);
          setVaultStatusError("");
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setVaultStatus(null);
          setVaultStatusError(
            err instanceof Error ? err.message : "Vault status could not be loaded.",
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const loadBalances = useCallback(async (target: string) => {
    const trimmed = target.trim();
    if (!isAddress(trimmed)) {
      setError("Enter a valid 0x-prefixed Base address.");
      setResult(null);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const response = await api<MainnetBalancesResponse>(
        `/api/mainnet/balances?address=${encodeURIComponent(trimmed)}`,
      );
      setResult(response);
    } catch (err) {
      setResult(null);
      setError(err instanceof Error ? err.message : "Could not read Base Mainnet balances.");
    } finally {
      setLoading(false);
    }
  }, []);

  const encoder = useMemo(() => {
    try {
      const suffix = encodeSuffix(builderCode);
      const decoded = decodeSuffix(suffix);
      const matchesVector =
        builderCode.trim() === DOCUMENTED_VECTOR && suffix === DOCUMENTED_SUFFIX;
      return { suffix, decoded, error: "", matchesVector };
    } catch (err) {
      return {
        suffix: "",
        decoded: null,
        error:
          err instanceof BuilderAttributionError
            ? err.message
            : "Could not encode this builder code.",
        matchesVector: false,
      };
    }
  }, [builderCode]);

  const usdc = result?.balances.find((balance) => balance.symbol === "USDC");
  const readsEnabled = environment?.mainnetReads === true;
  const readOnly = isReadOnlyEnvironment(environment) || environment === null;
  const writesActive = vaultStatus?.writesActive === true;
  const vaultBadge = writesActive
    ? vaultStatus?.paused
      ? "wallet-signed writes · vault paused"
      : "wallet-signed writes active"
    : vaultStatus?.deployed
      ? "vault deployed · writes blocked"
      : "writes blocked";

  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      window.setTimeout(() => setCopied(""), 1_800);
    } catch {
      setCopied("");
    }
  }

  return (
    <div className="page-width mainnet-page">
      <header className="mainnet-hero">
        <div>
          <p className="eyebrow">
            <span className="eyebrow-dot" />
            Base Mainnet · chain 8453 · {writesActive ? "wallet-signed vault" : "read-only release"}
          </p>
          <h1>
            {writesActive ? "Production reserves." : "Production reads."}
            <br />
            <span className="gradient-text">
              {writesActive ? "Wallet-signed trades." : "No unapproved writes."}
            </span>
          </h1>
          <p className="hero-lead">
            {writesActive
              ? "This surface reads real Base Mainnet vault and wallet state. Trade preparation returns unsigned calldata only after the deployment, on-chain preflight, and owner-approval gates pass; your wallet signs and broadcasts."
              : "This surface reads real Base Mainnet balances for any public address and encodes ERC-8021 builder attribution locally. It never asks for a private key, never prepares a transaction, and never broadcasts one."}
          </p>
          <div className="mainnet-hero-actions">
            <a
              className="button button-primary button-large"
              href="#mainnet-balances"
              onClick={() => {
                if (address.length > 0) void loadBalances(address);
              }}
            >
              <WalletIcon size={16} /> Read balances
            </a>
            <a
              className="button button-ghost button-large"
              href={BASE_MAINNET_EXPLORER}
              target="_blank"
              rel="noopener noreferrer"
            >
              BaseScan <ArrowUpRight size={15} />
            </a>
          </div>
        </div>
        <div className="mainnet-hero-card">
          <span className="mainnet-shield">
            <ShieldIcon size={22} />
          </span>
          <h2>{writesActive ? "Non-custodial by construction" : "Read-only by construction"}</h2>
          <ul>
            <li>
              <CheckIcon size={13} /> JSON-RPC reads and vault quotes
            </li>
            <li>
              <CheckIcon size={13} /> No signer or broadcast path
            </li>
            <li>
              <CheckIcon size={13} />{" "}
              {writesActive ? "You approve every transaction" : "No approvals or swaps"}
            </li>
            <li>
              <CheckIcon size={13} />{" "}
              {writesActive ? "On-chain identity preflight" : "No real asset movement"}
            </li>
          </ul>
          <p className="muted small">
            {writesActive
              ? "Writes stay active only while the deployed, audited, owner-approved manifest and on-chain vault checks pass."
              : "Mainnet writes stay disabled until the owner approves a specific workflow in writing."}
          </p>
        </div>
      </header>

      <div className="notice-strip" role="status" aria-live="polite">
        <InfoIcon size={15} />
        <span>{environmentDisclosure(environment)}</span>
      </div>

      {vaultStatusError.length > 0 && vaultStatus === null && (
        <section className="panel" aria-label="Mainnet reserve vault status unavailable">
          <div className="callout callout-warn" role="alert">
            <InfoIcon size={15} />
            <p>
              <strong>Vault status is unavailable.</strong> Live deployment state could not be
              verified, so no read-only or write-ready claim is shown. {vaultStatusError}
            </p>
          </div>
        </section>
      )}

      {vaultStatus !== null && (
        <section className="panel" aria-label="Mainnet reserve vault status">
          <div className="panel-head">
            <div>
              <p className="eyebrow">00 · Reserve Vault (ADR-0013)</p>
              <h2>
                {vaultStatus.deployed
                  ? "KyroxMainnetVault · Live Reserve & Solvency"
                  : "KyroxMainnetVault · Not Deployed (Writes Blocked)"}
              </h2>
            </div>
            <span className={`sim-badge ${vaultStatus.writesActive ? "live" : ""}`}>
              {vaultBadge}
            </span>
          </div>
          {vaultStatus.writesActive && (
            <div className="callout callout-warn" role="alert">
              <LockIcon size={15} />
              <p>
                {vaultStatus.paused ? (
                  <>
                    <strong>The vault is paused.</strong> Trading is halted until the admin Safe
                    unpauses it. Sells and buys both revert while paused.
                  </>
                ) : (
                  <>
                    <strong>Real-money Base Mainnet trading is active.</strong> Trades settle in
                    real USDC against the vault reserve using Chainlink Data Feeds. Every
                    transaction is signed in your own wallet; KYROX never holds keys or broadcasts
                    on your behalf.
                  </>
                )}
              </p>
            </div>
          )}
          {vaultStatus.deployed && vaultStatus.solvency !== null ? (
            <div className="mainnet-metrics">
              <div>
                <span className="muted small">USDC Reserve</span>
                <strong>${readableAmount(vaultStatus.solvency.reserveUsdc, 2)}</strong>
              </div>
              <div>
                <span className="muted small">Liabilities</span>
                <strong>${readableAmount(vaultStatus.solvency.liabilitiesUsdc, 2)}</strong>
              </div>
              <div>
                <span className="muted small">Required Reserve</span>
                <strong>${readableAmount(vaultStatus.solvency.requiredReserveUsdc, 2)}</strong>
              </div>
              <div>
                <span className="muted small">Excess / Status</span>
                <strong>
                  ${readableAmount(vaultStatus.solvency.excessUsdc, 2)} (
                  {vaultStatus.solvency.solvent ? "Solvent" : "Undercollateralized"})
                </strong>
              </div>
            </div>
          ) : (
            <p className="muted small">
              {vaultStatus.deployed
                ? "The vault is deployed, but writes remain fail-closed until every readiness reason above is resolved."
                : "Mainnet writes remain fail-closed until `KyroxMainnetVault` is deployed, audited, verified, and approved in `deployments/base-mainnet.json`."}
              {vaultStatus.readinessReasons.length > 0
                ? ` Blocking checks: ${vaultStatus.readinessReasons.join(" ")}`
                : ""}
            </p>
          )}
        </section>
      )}

      <section className="split-panel mainnet-balance-panel" id="mainnet-balances">
        <div className="panel">
          <div className="panel-head">
            <div>
              <p className="eyebrow">01 · Wallet data</p>
              <h2>Read a Base Mainnet address</h2>
            </div>
            <span className={`sim-badge ${readsEnabled ? "live" : ""}`}>
              {readsEnabled ? "reads enabled" : "reads disabled"}
            </span>
          </div>
          <p className="muted">
            Wallet connection is optional. Paste any public address; reads consume no gas. The
            server verifies the RPC chain id and each token&apos;s on-chain decimals before showing
            a balance.
          </p>
          <form
            className="mainnet-form"
            onSubmit={(event) => {
              event.preventDefault();
              void loadBalances(address);
            }}
          >
            <label htmlFor="mainnet-address">Public address</label>
            <div className="mainnet-input-row">
              <input
                id="mainnet-address"
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                placeholder="0x…"
                spellCheck={false}
                autoComplete="off"
                maxLength={42}
              />
              <button
                type="submit"
                className="button button-primary"
                disabled={loading || !readsEnabled}
              >
                {loading ? (
                  "Reading…"
                ) : (
                  <>
                    <RefreshIcon size={15} /> Read balances
                  </>
                )}
              </button>
            </div>
          </form>

          {suggestedAddress.length > 0 && (
            <div className="mainnet-suggested">
              <span className="muted small">
                Connected: <code>{shortAddress(suggestedAddress)}</code>
              </span>
              <button
                type="button"
                className="text-link small"
                onClick={() => {
                  setAddress(suggestedAddress);
                  void loadBalances(suggestedAddress);
                }}
                disabled={loading}
              >
                Use this address
              </button>
            </div>
          )}

          {error.length > 0 && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {!readsEnabled && (
            <div className="callout callout-warn">
              <LockIcon size={16} />
              <p>
                Mainnet reads are not enabled on this deployment. Set{" "}
                <code>MAINNET_READS_ENABLED=true</code> and a server-side{" "}
                <code>BASE_MAINNET_RPC_URL</code> to turn this panel on.
              </p>
            </div>
          )}

          {result !== null && (
            <div className="mainnet-result" aria-live="polite">
              <div className="mainnet-result-meta">
                <span>
                  <strong>{result.chainName}</strong> · chain {result.chainId}
                </span>
                <span className="muted small">
                  block {Number(result.blockNumber).toLocaleString("en-US")} ·{" "}
                  {result.rpcMode === "configured" ? "dedicated RPC" : "public RPC fallback"}
                </span>
                <span className="muted small">
                  {shortAddress(result.address)} ·{" "}
                  {new Date(result.asOf).toLocaleTimeString("en-US")}
                </span>
              </div>
              <div className="mainnet-balance-grid">
                {result.balances.map((balance) => (
                  <article className="mainnet-balance-card" key={balance.symbol}>
                    <span className="mainnet-asset-symbol">{balance.symbol}</span>
                    <strong>{readableAmount(balance.formatted, balance.decimals)}</strong>
                    <span className="muted small">{balance.name}</span>
                    <span className="mainnet-balance-foot">
                      {balance.decimals} decimals
                      {balance.address === null ? " · native" : ""}
                      {balance.valuation === "usd-stable" ? " · ≈ 1 USD" : ""}
                    </span>
                    {balance.address !== null && (
                      <a
                        className="text-link small"
                        href={`${BASE_MAINNET_EXPLORER}/token/${balance.address}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Contract <ArrowUpRight size={11} />
                      </a>
                    )}
                  </article>
                ))}
              </div>
              {result.warnings.length > 0 && (
                <div className="callout callout-warn">
                  <InfoIcon size={16} />
                  <div>
                    {result.warnings.map((warning) => (
                      <p key={warning}>{warning}</p>
                    ))}
                  </div>
                </div>
              )}
              <p className="muted small">
                Only USDC is treated as 1:1 USD. ETH, WETH, cbBTC, AERO and VIRTUAL are shown as
                token quantities because no approved mainnet valuation source is configured.
                {usdc?.stableUsdValue !== undefined ? ` USDC balance: ${usdc.stableUsdValue}.` : ""}
              </p>
            </div>
          )}
        </div>

        <aside className="panel mainnet-facts">
          <p className="eyebrow">Environment</p>
          <h2>{environmentShortLabel(environment)}</h2>
          <dl>
            <div>
              <dt>Chain id</dt>
              <dd>8453 / 0x2105</dd>
            </div>
            <div>
              <dt>RPC</dt>
              <dd>server-side only</dd>
            </div>
            <div>
              <dt>Explorer</dt>
              <dd>basescan.org</dd>
            </div>
            <div>
              <dt>Writes</dt>
              <dd>{writesActive ? "unsigned wallet calldata" : "disabled"}</dd>
            </div>
            <div>
              <dt>Signer</dt>
              <dd>none configured</dd>
            </div>
            <div>
              <dt>Balances</dt>
              <dd>read-only JSON-RPC</dd>
            </div>
          </dl>
          <p className="muted small">
            {writesActive
              ? "This deployment prepares unsigned calldata only. Your wallet signs and broadcasts; KYROX holds no key and cannot move funds."
              : readOnly
                ? "This deployment is explicitly read-only. The wallet can switch networks, but no transaction button is wired to mainnet."
                : "This environment has a write path for its configured chain. Do not reuse its keys or environment variables on mainnet."}
          </p>
        </aside>
      </section>

      <section className="split-panel mainnet-attribution">
        <div className="panel">
          <div className="panel-head">
            <div>
              <p className="eyebrow">02 · Builder attribution</p>
              <h2>ERC-8021 suffix encoder</h2>
            </div>
            <span className="sim-badge">local · no broadcast</span>
          </div>
          <p className="muted">
            The encoder matches the migration handoff&apos;s schema-0 byte layout. Encoding is not
            verification: a suffix is only recognised after the current official Base tooling
            confirms it. This page never appends the suffix to a transaction.
          </p>
          <label className="mainnet-code-label" htmlFor="builder-code">
            Builder code
          </label>
          <div className="mainnet-input-row">
            <input
              id="builder-code"
              value={builderCode}
              onChange={(event) => setBuilderCode(event.target.value)}
              placeholder="bc_…"
              spellCheck={false}
              autoComplete="off"
              maxLength={128}
            />
            <button
              type="button"
              className="button button-ghost"
              onClick={() => void copy(encoder.suffix, "suffix")}
              disabled={encoder.suffix.length === 0}
            >
              <CopyIcon size={15} /> {copied === "suffix" ? "Copied" : "Copy suffix"}
            </button>
          </div>
          {encoder.error.length > 0 ? (
            <p className="form-error" role="alert">
              {encoder.error}
            </p>
          ) : (
            <div className="mainnet-code-output">
              <span className="muted small">Suffix hex</span>
              <code>{encoder.suffix}</code>
              <span className={`sim-badge ${encoder.matchesVector ? "live" : ""}`}>
                {encoder.matchesVector
                  ? "documented vector matched"
                  : `${encoder.decoded?.codeBytes ?? 0} code bytes`}
              </span>
            </div>
          )}
          <div className="mainnet-vector">
            <button
              type="button"
              className="text-link small"
              onClick={() => setBuilderCode(DOCUMENTED_VECTOR)}
            >
              Load documented vector
            </button>
            <span className="muted small">
              Expected <code>{DOCUMENTED_SUFFIX}</code>
            </span>
          </div>
        </div>

        <aside className="panel mainnet-facts">
          <p className="eyebrow">Before any mainnet write</p>
          <h2>Owner approval is a hard gate</h2>
          <ol className="mainnet-checklist">
            <li>Written approval for the exact transaction and network</li>
            <li>Verified contract address and token decimals</li>
            <li>Estimated gas and maximum spend disclosed</li>
            <li>Destination and spender confirmed</li>
            <li>Receipt checked on BaseScan after mining</li>
            <li>Builder Circle status confirmed separately</li>
          </ol>
          <div className="callout callout-warn">
            <CodeIcon size={16} />
            <p>
              No developer needs a private key or seed phrase. Requesting or using real mainnet
              assets without the owner&apos;s explicit approval is out of scope.
            </p>
          </div>
        </aside>
      </section>
    </div>
  );
}
