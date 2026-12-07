# KYROX Base Mainnet Audit Handoff Brief

- **Target chain:** Base Mainnet (`8453` / `0x2105`)
- **Solidity compiler:** `0.8.28`, EVM `cancun`, optimizer enabled (`200` runs)
- **Pinned dependencies:** OpenZeppelin Contracts `v5.6.1`, `forge-std` `v1.17.0`
- **Architecture reference:** [ADR-0013](adr/0013-base-mainnet-reserve-vault-and-write-gate.md) & [THREAT_MODEL.md](THREAT_MODEL.md)

## 1. Contracts in Scope

| File                                                          | LOC | Purpose                                                                                                                                      | Coverage (`forge coverage --ir-minimum`)                                |
| ------------------------------------------------------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `packages/contracts/src/mainnet/KyroxMainnetVault.sol`        | 542 | Reserve-backed USDC vault, Chainlink pricing + Base L2 sequencer uptime check, solvency invariant, spread, per-asset/per-tx/daily caps, RBAC | **94.42%** lines (186/197), **90.75%** statements, **90.00%** functions |
| `packages/contracts/src/mainnet/KyroxSyntheticStock.sol`      | 53  | Vault-only mint/burn ERC-20 synthetic stock token (`kAAPL`, etc.)                                                                            | **100.00%** lines (17/17), **100.00%** functions                        |
| `packages/contracts/src/interfaces/AggregatorV3Interface.sol` | 20  | Minimal Chainlink AggregatorV3 interface                                                                                                     | Interface                                                               |
| `packages/contracts/script/DeployMainnet.s.sol`               | 132 | Hardware-wallet / keystore deployment script, Safe admin handover, role renunciation                                                         | Deployment script (dry-run before broadcast)                            |

## 2. Core Invariants to Verify

1. **Solvency:** Every `buy()` checks `reserve * 10_000 >= liabilities * collateralRatioBps`, where stale, non-positive, future, or reverting feeds value liabilities conservatively at `maxPriceUsdc`.
2. **No reserve extraction via excess withdrawal:** `withdrawExcessReserve()` checks sequencer uptime and caps withdrawal strictly at `solvency().excess`.
3. **No zero-risk round-trip arbitrage:** Spread rounds against the trader on both sides (`ceil` on buy execution price, `floor` on sell execution price), and output amounts always floor.
4. **Sells always remain open while unpaused:** Disabling buys (`setBuyEnabled(stock, false)`) never blocks holders from redeeming synthetic tokens for USDC.
5. **Strict RBAC separation:**
   - `DEFAULT_ADMIN_ROLE` (Safe multisig): lists assets, updates risk/asset params, enables buys, unpauses.
   - `GUARDIAN_ROLE`: may pause or disable buys; cannot unpause or enable buys.
   - `RESERVE_MANAGER_ROLE`: deposits USDC and withdraws excess above required collateral.
   - Deployer renounces all roles in `DeployMainnet.s.sol`.
6. **Non-custodial web boundary:** `apps/web` never holds private keys (`signerConfigured: false`), fails closed on startup and `/api/mainnet/trades/prepare` unless `deployments/base-mainnet.json` carries a verified deployment and `ownerApproval` with `auditReportSha256`.

## 3. Known Focus Areas for Auditors

- **Oracle latency & spread sizing:** `spreadBps` must be configured above each Chainlink feed's deviation threshold; verify rounding edge cases across 0–18 feed decimals and 1–18 token decimals.
- **Asset list loop gas bound:** `solvency()` iterates `_assetList` (capped at `MAX_ASSETS = 16`). Verify worst-case gas when all 16 assets have non-zero supply and feeds revert.
- **Price spikes & undercollateralization:** When an underlying stock jumps sharply, buys revert (`Undercollateralized`) while sells continue paying out of the remaining USDC reserve until `InsufficientReserve`. Confirm desired behavior under extreme market gaps / weekend opens.
- **Canonical USDC assumptions:** `KyroxMainnetVault` verifies `decimals() == 6` at construction and checks balance deltas on `_pullUsdc`, `_mintChecked`, and `_pullAndBurnChecked`. Verify compatibility with Base Mainnet USDC (`0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`) upgradeability/blacklist behavior.

## 4. Reproducing Tests Locally

```bash
# Solidity unit, fuzz, invariant, and shared golden-vector tests (131 passing)
cd packages/contracts
forge test

# Coverage report
forge coverage --ir-minimum --report summary

# TypeScript core, protocol, and web suites (537 passing)
cd ../..
npx pnpm@12.21.0 test
```
