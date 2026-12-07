# KYROX Base Mainnet Audit Handoff Brief

- **Target chain:** Base Mainnet (`8453` / `0x2105`)
- **Solidity compiler:** `0.8.28`, EVM `cancun`, optimizer enabled (`200` runs)
- **Pinned dependencies:** OpenZeppelin Contracts `v5.6.1`, `forge-std` `v1.17.0`
- **Architecture reference:** [ADR-0013](adr/0013-base-mainnet-reserve-vault-and-write-gate.md) & [THREAT_MODEL.md](THREAT_MODEL.md)

## 1. Contracts in Scope

| File                                                          | LOC | Purpose                                                                                                                                                                             | Coverage (`forge coverage --ir-minimum`)                                |
| ------------------------------------------------------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `packages/contracts/src/mainnet/KyroxMainnetVault.sol`        | 583 | Reserve-backed USDC vault, Chainlink pricing + Base L2 sequencer uptime check, solvency invariant, spread, per-asset/per-tx/daily buy caps, RBAC, governed feed migration           | **95.83%** lines (207/216), **90.85%** statements, **96.88%** functions |
| `packages/contracts/src/mainnet/KyroxSyntheticStock.sol`      | 56  | Vault-only mint/burn ERC-20 synthetic stock token (`kAAPL`, etc.)                                                                                                                   | **100.00%** lines (17/17), **100.00%** functions                        |
| `packages/contracts/src/interfaces/AggregatorV3Interface.sol` | 20  | Minimal Chainlink AggregatorV3 interface                                                                                                                                            | Interface                                                               |
| `packages/contracts/script/DeployMainnet.s.sol`               | 240 | Hardware-wallet / keystore deployment script, canonical USDC/sequencer checks, Safe owners/threshold validation, exact feed metadata checks, Safe admin handover, role renunciation | Deployment script (fork-rehearsed before broadcast)                     |

## 2. Core Invariants to Verify

1. **Solvency:** Every `buy()` checks `reserve * 10_000 >= liabilities * collateralRatioBps`. State-changing solvency checks require a fresh, valid, in-band feed for every outstanding supply; stale/reverting feeds cannot reduce apparent liabilities or create withdrawable excess.
2. **No reserve extraction via excess withdrawal:** `withdrawExcessReserve()` requires fresh in-band prices for every supply-bearing asset and caps withdrawal strictly at `solvency().excess`.
3. **No zero-risk round-trip arbitrage:** Spread rounds against the trader on both sides (`ceil` on buy execution price, `floor` on sell execution price), and output amounts always floor.
4. **Sells always remain open while unpaused:** Disabling buys (`setBuyEnabled(stock, false)`) never blocks holders from redeeming synthetic tokens for USDC. Sells also do not consume the daily buy allowance, so a saturated buy limit cannot trap exits.
5. **Failed-feed exit:** With buys disabled, the Safe may replace a broken/deprecated feed (`setAssetFeed`) after re-verifying its decimals; holders can then redeem against the healthy feed.
6. **Strict RBAC separation:**
   - `DEFAULT_ADMIN_ROLE` (Safe multisig): lists assets, updates risk/asset params, enables buys, unpauses.
   - `GUARDIAN_ROLE`: may pause or disable buys; cannot unpause or enable buys.
   - `RESERVE_MANAGER_ROLE`: deposits USDC and withdraws excess above required collateral.
   - Deployer renounces all roles in `DeployMainnet.s.sol`.
7. **Non-custodial web boundary:** `apps/web` never holds private keys (`signerConfigured: false`), fails closed on startup and `/api/mainnet/trades/prepare` unless the app itself is Base Mainnet, the write gate is active, and an on-chain preflight matches the manifest vault, canonical USDC, sequencer feed, Safe admin role, asset/feed/decimals, paused/buy-enabled state, and live risk limits. A populated manifest shared with a Sepolia/local deployment cannot activate mainnet calldata.
8. **Deployment:** `DeployMainnet.s.sol` requires an explicit public deployer address, rejects private-key environment variables, checks canonical USDC/sequencer, requires a Safe with owners/threshold, verifies feed decimals/descriptions, and renounces the deployer's roles.

## 3. Known Focus Areas for Auditors

- **Oracle latency & spread sizing:** `spreadBps` must be configured above each Chainlink feed's deviation threshold; verify rounding edge cases across 0–18 feed decimals and 1–18 token decimals.
- **Staleness transitions:** verify a fresh out-of-band answer cannot make excess reserve withdrawable after it becomes stale, and that all supply-bearing feeds are enforced on buys/withdrawals.
- **Asset list loop gas bound:** `solvency()` iterates `_assetList` (capped at `MAX_ASSETS = 16`). Verify worst-case gas when all 16 assets have non-zero supply and feeds revert.
- **Price spikes & undercollateralization:** When an underlying stock jumps sharply, buys revert (`Undercollateralized`) while sells continue paying out of the remaining USDC reserve until `InsufficientReserve`. Confirm desired behavior under extreme market gaps / weekend opens.
- **Daily buy cap vs redemption:** buys consume the per-address daily cap; sells keep only the per-trade cap. Confirm the split cannot be used to bypass exposure limits.
- **Governed feed replacement:** `setAssetFeed` is admin-only while buys are disabled. Confirm it cannot be used to manipulate an open market and that a replacement restores holder exits.
- **Canonical USDC assumptions:** `KyroxMainnetVault` verifies `decimals() == 6` at construction and checks balance deltas on `_pullUsdc`, `_mintChecked`, and `_pullAndBurnChecked`. The canonical address itself is enforced by the deployment script and web preflight, not by the constructor. Verify compatibility with Base Mainnet USDC (`0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`) upgradeability/blacklist behavior.

## 4. Reproducing Tests Locally

```bash
# Solidity unit, fuzz, invariant, deployment-rehearsal, and golden-vector tests (140 passing)
cd packages/contracts
forge test

# Coverage report
forge coverage --ir-minimum --report summary

# Local Base Mainnet fork rehearsal (no broadcast, no key)
cd ../..
BASE_MAINNET_RPC_URL=https://... pnpm mainnet:rehearse

# TypeScript core, protocol, web, and cross-surface suites
npx pnpm@12.21.0 test
```
