/** Human-readable labels for the product UI. API and contract symbols stay unchanged. */
import type { EnvironmentInfo } from "./market-types";

const ASSET_NAMES: Readonly<Record<string, string>> = {
  tAAPL: "Apple",
  tNVDA: "NVIDIA",
  tMSFT: "Microsoft",
  tGOOGL: "Google",
  tAMZN: "Amazon",
  tTSLA: "Tesla",
  tMETA: "Meta",
  tUSDC: "USD",
};

export function assetDisplayName(symbol: string): string {
  return ASSET_NAMES[symbol] ?? symbol;
}

export function settlementDisplayName(): string {
  return ASSET_NAMES.tUSDC ?? "USD";
}

export function isDemoEnvironment(environment: EnvironmentInfo | null | undefined): boolean {
  return environment?.mode === "demo";
}

export function isReadOnlyEnvironment(environment: EnvironmentInfo | null | undefined): boolean {
  return (
    environment?.readOnly === true ||
    environment?.mode === "base-mainnet" ||
    environment?.mode === "demo" ||
    environment?.mode === "local-anvil"
  );
}

export function environmentShortLabel(environment: EnvironmentInfo | null | undefined): string {
  switch (environment?.mode) {
    case "demo":
      return "Live";
    case "local-anvil":
      return "Anvil · testnet";
    case "base-sepolia":
      return "Base Sepolia";
    case "base-mainnet":
      return "Base Mainnet · read-only";
    default:
      return environment === null || environment === undefined
        ? "Checking environment"
        : `Testnet · chain ${environment.chainId}`;
  }
}

export function environmentLabel(environment: EnvironmentInfo | null | undefined): string {
  switch (environment?.mode) {
    case "demo":
      return "Live";
    case "local-anvil":
      return `${environment.chainName} · local testnet`;
    case "base-sepolia":
      return `${environment.chainName} testnet`;
    case "base-mainnet":
      return `${environment.chainName} · reserve console`;
    default:
      return environmentShortLabel(environment);
  }
}

export function environmentDisclosure(environment: EnvironmentInfo | null | undefined): string {
  switch (environment?.mode) {
    case "demo":
      return "Market data is sourced from public market feeds and may be delayed. Nothing on this site is investment advice, an offer, or a solicitation.";
    case "local-anvil":
      return "Local Anvil testnet: settlement uses local contracts, while prices and balances are simulated. No real funds or shares are issued.";
    case "base-sepolia":
      if (environment.contracts === "deployed") {
        return `Base Sepolia testnet: settlement uses deployed testnet contracts.${
          environment.pricePublication === "simulated" ? " Reference prices are simulated." : ""
        } No real shares or funds are issued.`;
      }
      return `Base Sepolia testnet: contracts are not deployed in this environment, so on-chain settlement is unavailable.${
        environment.pricePublication === "simulated" ? " Reference prices are simulated." : ""
      } No real shares or funds are issued.`;
    case "base-mainnet":
      return `Base Mainnet: real wallet balances can be read from chain ${
        environment.chainId
      }, while market data and preview balances remain simulated. Trade preparation is disabled unless the deployed, audited, owner-approved vault gates are active${
        environment.mainnetReads === true
          ? "."
          : "; mainnet reads are also disabled on this deployment."
      }`;
    default:
      return "Checking the environment. Simulation and testnet status will appear when available.";
  }
}

export function priceSourceLabel(environment: EnvironmentInfo | null | undefined): string {
  switch (environment?.mode) {
    case "demo":
      return "live market feed";
    case "local-anvil":
      return "local reference feed";
    case "base-sepolia":
      return environment.pricePublication === "simulated"
        ? "reference feed · simulated"
        : "configured reference feed";
    case "base-mainnet":
      return environment.pricePublication === "simulated"
        ? "reference feed · read-only"
        : "configured reference feed · read-only";
    default:
      return "reference feed · checking";
  }
}

export function contractsLabel(environment: EnvironmentInfo | null | undefined): string {
  switch (environment?.contracts) {
    case "deployed":
      return environment.mode === "base-mainnet" ? "deployed · mainnet" : "deployed · testnet";
    case "local":
      return "local contracts only";
    case "not-deployed":
      if (environment?.mode === "demo") return "off-chain";
      return environment?.mode === "base-mainnet" ? "not deployed on mainnet" : "not deployed";
    default:
      return "checking";
  }
}

export function balanceQualification(environment: EnvironmentInfo | null | undefined): string {
  if (environment === null || environment === undefined) return "Balance environment unavailable";
  if (environment.mode === "base-mainnet") return "Mainnet balances are live";
  if (environment.mode === "demo") return "Account balances";
  return `Balances on ${environment.chainName}`;
}

export function transactionExplorerUrl(
  environment: EnvironmentInfo | null | undefined,
  txHash: string,
): string | null {
  if (!/^0x[a-fA-F0-9]{64}$/.test(txHash)) return null;
  if (environment?.mode === "base-mainnet") return `https://basescan.org/tx/${txHash}`;
  if (environment?.mode !== "base-sepolia") return null;
  return `https://sepolia.basescan.org/tx/${txHash}`;
}
