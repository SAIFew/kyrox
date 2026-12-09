"use client";

import {
  contractsLabel,
  environmentDisclosure,
  environmentShortLabel,
  priceSourceLabel,
} from "../lib/presentation";
import { useAccount } from "./account-provider";
import { RefreshIcon } from "./icons";

export function HomeEnvironmentFacts() {
  const { environment, environmentStatus, refreshAll } = useAccount();
  const unavailable = environmentStatus === "error" && environment === null;
  return (
    <div className="home-status">
      <div>
        <span>Network</span>
        <strong>
          {environment === null
            ? unavailable
              ? "Unavailable"
              : "Checking…"
            : `${environment.chainName} · ${environment.chainId}`}
        </strong>
      </div>
      <div>
        <span>Contracts</span>
        <strong>{unavailable ? "Unavailable" : contractsLabel(environment)}</strong>
      </div>
      <div>
        <span>Price feed</span>
        <strong>{unavailable ? "Unavailable" : priceSourceLabel(environment)}</strong>
      </div>
      <div>
        <span>Agent bridge</span>
        <strong>Read-only MCP</strong>
      </div>
      {unavailable && (
        <div className="home-status-recovery">
          <span>The environment endpoint could not be reached.</span>
          <button type="button" className="text-link small" onClick={() => void refreshAll()}>
            <RefreshIcon size={13} /> Retry
          </button>
        </div>
      )}
    </div>
  );
}

export function MarketsEnvironmentMeta() {
  const { environment, environmentStatus } = useAccount();
  const unavailable = environmentStatus === "error" && environment === null;
  return (
    <div className="page-head-meta" role="status" aria-live="polite">
      <span className="sim-badge">
        {unavailable ? "environment unavailable" : "Reference venue"}
      </span>
      <span className="muted small">
        {environment === null
          ? unavailable
            ? "Status API did not respond"
            : "Checking network…"
          : `${environment.chainName} · chain ${environment.chainId}`}
      </span>
    </div>
  );
}

export function DevelopersEnvironmentMeta() {
  const { environment } = useAccount();
  return (
    <div className="page-head-meta" role="status" aria-live="polite">
      <span className="sim-badge live">read-only bridge</span>
      <span className="muted small">MCP 2025-06-18 · Streamable HTTP</span>
      <span className="muted small">{environmentShortLabel(environment)}</span>
    </div>
  );
}

export function DevelopersDataBadge() {
  const { environment } = useAccount();
  return <span className="sim-badge">{priceSourceLabel(environment)}</span>;
}

export function DevelopersEnvironmentNote() {
  const { environment } = useAccount();
  return (
    <span role="status" aria-live="polite">
      {environmentDisclosure(environment)} Tool responses retain per-observation simulation flags;
      the bridge itself never signs or sends.
    </span>
  );
}
