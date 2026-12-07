/** Human-readable labels for the product UI. API and contract symbols stay unchanged. */
import type { EnvironmentInfo } from "./market-types";

const ASSET_NAMES: Readonly<Record<string, string>> = {
  tAAPL: "Test Apple",
  tNVDA: "Test NVIDIA",
  tMSFT: "Test Microsoft",
  tGOOGL: "Test Google",
  tAMZN: "Test Amazon",
  tTSLA: "Test Tesla",
  tMETA: "Test Meta",
  tUSDC: "Test USDC",
};

export function assetDisplayName(symbol: string): string {
  return ASSET_NAMES[symbol] ?? symbol;
}

export function settlementDisplayName(): string {
  return ASSET_NAMES.tUSDC ?? "Test USDC";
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
      return "Demo · simulated";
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
      return "Demo · simulated off-chain venue";
    case "local-anvil":
      return `${environment.chainName} · simulated testnet`;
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
      return "Demo environment: prices and balances are simulated, fills stay off-chain, and no contracts are deployed.";
    case "local-anvil":
      return "Local Anvil testnet: settlement uses local contracts, while prices and balances are simulated. No real funds.";
    case "base-sepolia":
      if (environment.contracts === "deployed") {
        return `Base Sepolia testnet: settlement uses deployed testnet contracts.${
          environment.pricePublication === "simulated" ? " Reference prices are simulated." : ""
        } Testnet assets have no real-world value.`;
      }
      return `Base Sepolia testnet: contracts are not deployed in this environment, so on-chain settlement is unavailable.${
        environment.pricePublication === "simulated" ? " Reference prices are simulated." : ""
      }`;
    case "base-mainnet":
      return `Base Mainnet: real wallet balances can be read from chain ${
        environment.chainId
      }, while market data and demo balances remain simulated. Trade preparation is disabled unless the deployed, audited, owner-approved vault gates are active${
        environment.mainnetReads === true
          ? "."
          : "; mainnet reads are also disabled on this deployment."
      }`;
    default:
      return "Checking the environment. Simulation and testnet qualifications appear with each observation.";
  }
}

export function priceSourceLabel(environment: EnvironmentInfo | null | undefined): string {
  switch (environment?.mode) {
    case "demo":
      return "simulated reference feed";
    case "local-anvil":
      return "simulated local reference feed";
    case "base-sepolia":
      return environment.pricePublication === "simulated"
        ? "simulated reference feed"
        : "configured reference feed";
    case "base-mainnet":
      return environment.pricePublication === "simulated"
        ? "simulated reference feed · read-only"
        : "configured reference feed · read-only";
    default:
      return "reference feed · checking";
  }
}

export function observationBadge(
  environment: EnvironmentInfo | null | undefined,
  observation?: { readonly simulated?: boolean | null } | null,
): string {
  if (environment === null || environment === undefined) return "checking";
  if (observation?.simulated === true || environment.simulated === true) return "simulated";
  return "testnet";
}

export function contractsLabel(environment: EnvironmentInfo | null | undefined): string {
  switch (environment?.contracts) {
    case "deployed":
      return environment.mode === "base-mainnet" ? "deployed · mainnet" : "deployed · testnet";
    case "local":
      return "local contracts only";
    case "not-deployed":
      return environment?.mode === "base-mainnet" ? "not deployed on mainnet" : "not deployed";
    default:
      return "checking";
  }
}

export function balanceQualification(environment: EnvironmentInfo | null | undefined): string {
  if (environment === null || environment === undefined) return "balance environment unavailable";
  if (environment.mode === "base-mainnet") return "simulated balances · mainnet read-only";
  return environment.simulated ? "simulated balances" : "testnet balances";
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
