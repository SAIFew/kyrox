# ADR-0013: Base Mainnet Reserve-Backed Vault and Fail-Closed Write Gate

- **Status:** Accepted (Implementation ready; production activation pending audit, legal review, deployment, and owner approval)
- **Date:** 2026-12-04
- **Supersedes:** Absolute write ban in [ADR-0012](0012-base-mainnet-read-only-release.md) (only when all fail-closed deployment and owner-approval gates pass)

## Context

`KyroxExchange.sol` (Base Sepolia) cannot be deployed on Base Mainnet with real USDC because it mints and burns `TestUSDC` directly. Canonical Base Mainnet USDC (`0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`) cannot be minted or burned by KYROX, and admin-published prices (`setPrice`) are unacceptable when real user funds are at risk.

## Decision

1. **Reserve-backed vault (`KyroxMainnetVault.sol`) & synthetic stock tokens (`KyroxSyntheticStock.sol`)**
   - Settles exclusively in canonical Base Mainnet USDC (`decimals() == 6` verified at construction).
   - Reads prices solely from Chainlink `AggregatorV3Interface` Data Feeds, gated by the Base L2 Sequencer Uptime Feed (`0xBCF85224fc0756B9Fa45aA7892530B47e10b6433`) plus a 1-hour grace period, per-asset staleness windows, `answer > 0`, and min/max price bands. There is no admin `setPrice`.
   - Enforces solvency on every buy (`reserve * 10_000 >= liabilities * collateralRatioBps`). State-changing solvency checks require a fresh, valid, in-band price for every outstanding supply, so a stale or out-of-band answer cannot reduce apparent liabilities; sells require only the traded asset's fresh feed.
   - Applies a configurable spread (`spreadBps <= 500`, must exceed the feed deviation threshold) to blunt oracle-latency arbitrage, plus per-asset supply caps, per-trade USDC caps, and per-address UTC daily **buy** volume caps. Sells keep the per-trade cap but do not consume the daily buy allowance, so risk-reducing redemptions cannot be trapped.
   - Separates roles: `DEFAULT_ADMIN_ROLE` (must be a Safe multisig contract), `GUARDIAN_ROLE` (may pause or disable buys; cannot unpause or re-enable), and `RESERVE_MANAGER_ROLE` (may deposit reserve and withdraw only excess above required collateral).
   - Newly listed assets start with `buyEnabled = false`.
   - The admin Safe may replace a broken or deprecated feed only while buys are disabled, so holders are not permanently trapped by a failed oracle.

2. **Non-custodial unsigned calldata only**
   - Server-side private keys, seed phrases, and signing remain forbidden (`signerConfigured: false`).
   - `POST /api/mainnet/trades/prepare` returns unsigned `approve` + `buy`/`sell` calldata for the user's own wallet to sign and broadcast. It is allowed only on a Base Mainnet deployment whose write gate is active; a deployed manifest shared with another environment cannot activate calldata there.
   - Preparation re-verifies the vault's on-chain USDC, sequencer feed, Safe admin role, listed asset/feed/decimals, paused state, buy enablement, live risk limits, and fresh oracle quote before returning calldata.
   - `DeployMainnet.s.sol` refuses `PRIVATE_KEY` / `DEPLOYER_PRIVATE_KEY` env vars, requires an explicit public `KYROX_DEPLOYER_ADDRESS`, and requires `--account` (encrypted keystore) or `--ledger`, reading reviewed addresses from `packages/contracts/config/base-mainnet.json`.

3. **Fail-closed activation gate**
   - `MAINNET_WRITES_ENABLED=true` is rejected at startup unless `MAINNET_READS_ENABLED=true` and `deployments/base-mainnet.json` has `status: "deployed"`, `writesEnabled: true`, `signerConfigured: false`, non-zero verified vault/sequencer/adminSafe addresses, canonical Base Mainnet USDC, at least one verified synthetic asset with a Chainlink feed, and a complete `ownerApproval` object (`approver`, `approvedAt`, `auditReportSha256`, `adrRef: "ADR-0013"`). Approval timestamps in the future and zero audit hashes are rejected.
   - `pnpm mainnet:check` with writes enabled also verifies the approved deployment config and audit report hash, then reads the live vault, Safe role, assets, feeds, decimals, and paused state on chain before reporting ready.
   - Until all conditions are satisfied, `deployments/base-mainnet.json` remains `"status": "read-only"` and all mainnet trade write routes return `403 mainnet_read_only`.

4. **Non-broadcast launch evidence**
   - `pnpm mainnet:rehearse` runs the deployment and full lifecycle against a local Base fork using canonical USDC and live Chainlink feeds. It funds a local reserve, enables one asset, buys, sells, withdraws excess, and checks guardian/admin behavior.
   - The rehearsal wrapper never adds `--broadcast` and never supplies a wallet or signing key. A successful rehearsal is technical evidence only; it does not replace the external audit, legal review, Safe review, reserve approval, or owner signature.

## Consequences

- Base Mainnet remains safely read-only by default until external audit, legal review, Safe deployment, reserve funding, and explicit owner approval are completed.
- Configured equity feeds are Coinbase B20 total-return NAV feeds with a 24-hour heartbeat. KYROX follows the product decision not to trade outside equity hours, so feeds left stale on weekends, holidays, or issuer pauses intentionally block buys and sells.
- TypeScript quote/solvency math (`@kyrox/core`) and Solidity vault math (`KyroxMainnetVault.sol`) share golden test vectors (`packages/core/fixtures/mainnet-vault-golden.json`).
- The deployment script has an offline end-to-end test plus a real Base fork rehearsal; neither is a substitute for an independent audit.
