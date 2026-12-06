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
   - Enforces solvency on every buy (`reserve * 10_000 >= liabilities * collateralRatioBps`), where liabilities value stale or reverting feeds conservatively at `maxPriceUsdc`.
   - Applies a configurable spread (`spreadBps <= 500`, must exceed the feed deviation threshold) to blunt oracle-latency arbitrage, plus per-asset supply caps, per-trade USDC caps, and per-address UTC daily volume caps.
   - Separates roles: `DEFAULT_ADMIN_ROLE` (must be a Safe multisig contract), `GUARDIAN_ROLE` (may pause or disable buys; cannot unpause or re-enable), and `RESERVE_MANAGER_ROLE` (may deposit reserve and withdraw only excess above required collateral).
   - Newly listed assets start with `buyEnabled = false`.

2. **Non-custodial unsigned calldata only**
   - Server-side private keys, seed phrases, and signing remain forbidden (`signerConfigured: false`).
   - `POST /api/mainnet/trades/prepare` returns unsigned `approve` + `buy`/`sell` calldata for the user's own wallet to sign and broadcast.
   - `DeployMainnet.s.sol` refuses `PRIVATE_KEY` / `DEPLOYER_PRIVATE_KEY` env vars and requires `--account` (encrypted keystore) or `--ledger`, reading reviewed addresses from `packages/contracts/config/base-mainnet.json`.

3. **Fail-closed activation gate**
   - `MAINNET_WRITES_ENABLED=true` is rejected at startup unless `deployments/base-mainnet.json` has `status: "deployed"`, `writesEnabled: true`, `signerConfigured: false`, non-zero verified vault/sequencer/adminSafe addresses, canonical Base Mainnet USDC, at least one verified synthetic asset with a Chainlink feed, and a complete `ownerApproval` object (`approver`, `approvedAt`, `auditReportSha256`, `adrRef`).
   - Until all conditions are satisfied, `deployments/base-mainnet.json` remains `"status": "read-only"` and all mainnet trade write routes return `403 mainnet_read_only`.

## Consequences

- Base Mainnet remains safely read-only by default until external audit, legal review, Safe deployment, reserve funding, and explicit owner approval are completed.
- TypeScript quote/solvency math (`@kyrox/core`) and Solidity vault math (`KyroxMainnetVault.sol`) share golden test vectors (`packages/core/fixtures/mainnet-vault-golden.json`).
