import { describe, expect, it } from "vitest";

import {
  BASE_MAINNET_ASSETS,
  BASE_MAINNET_CHAIN_ID,
  BASE_MAINNET_PROFILE,
  BASE_SEPOLIA_CHAIN_ID,
  BASE_SEPOLIA_PROFILE,
  CHAIN_PROFILES,
  chainProfile,
  chainProfileForId,
  isChainEnvironment,
  mainnetAsset,
  mainnetErc20Assets,
  parseChainEnvironment,
} from "../src/index.js";

describe("chain profiles", () => {
  it("pins the Base Sepolia and Base Mainnet identities", () => {
    expect(BASE_SEPOLIA_PROFILE.chainId).toBe(84_532);
    expect(BASE_SEPOLIA_PROFILE.chainIdHex).toBe("0x14a34");
    expect(BASE_SEPOLIA_PROFILE.publicRpcUrl).toBe("https://sepolia.base.org");
    expect(BASE_SEPOLIA_PROFILE.explorerUrl).toBe("https://sepolia.basescan.org");

    expect(BASE_MAINNET_PROFILE.chainId).toBe(8_453);
    expect(BASE_MAINNET_PROFILE.chainIdHex).toBe("0x2105");
    expect(BASE_MAINNET_PROFILE.publicRpcUrl).toBe("https://mainnet.base.org");
    expect(BASE_MAINNET_PROFILE.explorerUrl).toBe("https://basescan.org");
    expect(BASE_MAINNET_PROFILE.testnet).toBe(false);
  });

  it("exposes exactly two profiles and resolves them by id", () => {
    expect(Object.keys(CHAIN_PROFILES).sort()).toEqual(["base-mainnet", "base-sepolia"]);
    expect(chainProfile("base-mainnet")).toBe(BASE_MAINNET_PROFILE);
    expect(chainProfileForId(BASE_MAINNET_CHAIN_ID)).toBe(BASE_MAINNET_PROFILE);
    expect(chainProfileForId(BASE_SEPOLIA_CHAIN_ID)).toBe(BASE_SEPOLIA_PROFILE);
    expect(chainProfileForId(1)).toBeNull();
  });

  it("fails closed to Base Sepolia for unknown labels", () => {
    expect(parseChainEnvironment("base-mainnet")).toBe("base-mainnet");
    expect(parseChainEnvironment(" MAINNET ")).toBe("base-mainnet");
    expect(parseChainEnvironment("8453")).toBe("base-mainnet");
    expect(parseChainEnvironment("base-sepolia")).toBe("base-sepolia");
    expect(parseChainEnvironment("mainnet-with-a-typo")).toBe("base-sepolia");
    expect(parseChainEnvironment(undefined)).toBe("base-sepolia");
    expect(parseChainEnvironment(null)).toBe("base-sepolia");
    expect(parseChainEnvironment(8453)).toBe("base-sepolia");
  });

  it("narrows chain environment values", () => {
    expect(isChainEnvironment("base-mainnet")).toBe(true);
    expect(isChainEnvironment("base-sepolia")).toBe(true);
    expect(isChainEnvironment("mainnet")).toBe(false);
    expect(isChainEnvironment(8453)).toBe(false);
  });
});

describe("Base Mainnet asset registry", () => {
  it("contains the handoff assets with verified decimals", () => {
    const bySymbol = new Map(BASE_MAINNET_ASSETS.map((asset) => [asset.symbol, asset]));
    expect(bySymbol.get("ETH")?.kind).toBe("native");
    expect(bySymbol.get("ETH")?.decimals).toBe(18);
    expect(bySymbol.get("USDC")?.address?.toLowerCase()).toBe(
      "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
    );
    expect(bySymbol.get("USDC")?.decimals).toBe(6);
    expect(bySymbol.get("WETH")?.address?.toLowerCase()).toBe(
      "0x4200000000000000000000000000000000000006",
    );
    expect(bySymbol.get("WETH")?.decimals).toBe(18);
    expect(bySymbol.get("cbBTC")?.address?.toLowerCase()).toBe(
      "0xcbb7c0000ab88b473b1f5afd9ef808440eed33bf",
    );
    expect(bySymbol.get("cbBTC")?.decimals).toBe(8);
    expect(bySymbol.get("AERO")?.address?.toLowerCase()).toBe(
      "0x940181a94a35a4569e4529a3cdfb74e38fd98631",
    );
    expect(bySymbol.get("VIRTUAL")?.address?.toLowerCase()).toBe(
      "0x0b3e328455c4059eeb9e3f84b5543f74e24e7e1b",
    );
  });

  it("never invents USD valuations for volatile assets", () => {
    expect(mainnetAsset("USDC")?.valuation).toBe("usd-stable");
    expect(mainnetAsset("ETH")?.valuation).toBe("none");
    expect(mainnetAsset("cbBTC")?.valuation).toBe("none");
  });

  it("has unique checksummed addresses and valid decimals", () => {
    const addresses = mainnetErc20Assets().map((asset) => {
      expect(asset.address).not.toBeNull();
      expect(asset.address).toMatch(/^0x[0-9a-fA-F]{40}$/);
      expect(asset.decimals).toBeGreaterThanOrEqual(0);
      expect(asset.decimals).toBeLessThanOrEqual(77);
      return asset.address?.toLowerCase();
    });
    expect(new Set(addresses).size).toBe(addresses.length);
    expect(mainnetAsset("DOGE")).toBeNull();
  });
});
