# Base Mainnet read-only runbook (KYROX)

- **Status:** live read-only deployment
- **Live URL:** <https://kyrox-mainnet.vercel.app>
- **Vercel project:** `kyrox-mainnet` (`prj_WnmCw4FW134ckA8zv81oNJG94qck`)
- **Chain:** Base Mainnet, chain id `8453` / `0x2105`
- **Explorer:** <https://basescan.org>
- **Mode:** read-only. No signer, no transaction preparation, no broadcast.
- **Parent document:** the Base testnet-to-mainnet handoff supplied by the project owner.

This runbook is the exact procedure for the two-deployment setup: a Base Sepolia
testnet project for builders and creators, and a Base Mainnet read-only project
for production reads. Both live in this monorepo. The mainnet project deploys
from the separate `mainnet` branch so a testnet commit cannot silently promote
production.

## Current deployment state

| Item                      | Value                                                           |
| ------------------------- | --------------------------------------------------------------- |
| Mainnet production URL    | <https://kyrox-mainnet.vercel.app>                              |
| Mainnet project id        | `prj_WnmCw4FW134ckA8zv81oNJG94qck`                              |
| Mainnet production branch | `mainnet`                                                       |
| Testnet project           | existing `kyrox` project on `main`                              |
| Deployment protection     | SSO disabled on `kyrox-mainnet`; the read-only URL is public    |
| Git auto-deploy           | connected to `SAIFew/kyrox`; mainnet builds only from `mainnet` |

---

## 1. What is shipped in this release

| Surface                 | Base Sepolia project   | Base Mainnet project                      |
| ----------------------- | ---------------------- | ----------------------------------------- |
| App URL                 | testnet Vercel project | mainnet Vercel project                    |
| Chain identity          | `84532` / `0x14a34`    | `8453` / `0x2105`                         |
| Wallet network switch   | Base Sepolia           | Base Mainnet                              |
| Market data             | simulated, labelled    | simulated, labelled                       |
| Product portfolio       | simulated demo ledger  | simulated demo ledger                     |
| Real wallet balances    | not read               | `GET /api/mainnet/balances?address=0x...` |
| Transaction preparation | simulated venue only   | **blocked** (`403 mainnet_read_only`)     |
| Transaction broadcast   | never by KYROX         | **never**                                 |
| ERC-8021 encoder        | local vector tool      | local vector tool, no proof transaction   |
| Status                  | `/api/status`          | `/api/status` with chain 8453 checks      |
| Readiness               | signed-session secret  | signed-session secret + bounded RPC probe |

### Hard invariants

1. `MAINNET_WRITES_ENABLED` must be `false`. Setting it to `true` makes the app
   refuse to start. There is no signer or broadcast path to enable.
2. No private key, seed phrase, mnemonic, or funded wallet is present in the
   mainnet project.
3. Market data and demo balances are still simulated, and every response says so.
   Real balances are a separate, explicitly read-only surface.
4. The ERC-8021 encoder is not attribution verification. A suffix in calldata is
   not a Builder Circle submission.
5. No real asset is bought, bridged, spent, swapped, or moved by this release.

### Code map

| Concern                   | Location                                                                |
| ------------------------- | ----------------------------------------------------------------------- |
| Chain profiles            | `packages/core/src/chains.ts`                                           |
| Verified mainnet assets   | `packages/core/src/mainnet-assets.ts`                                   |
| ERC-8021 encoder + vector | `packages/protocol/src/erc8021.ts`                                      |
| Read-only balance reader  | `apps/web/lib/server/mainnet.ts`                                        |
| Balance endpoint          | `apps/web/app/api/mainnet/balances/route.ts`                            |
| Read-only UI              | `apps/web/app/mainnet/page.tsx`, `apps/web/components/mainnet-view.tsx` |
| Write guards              | `apps/web/app/api/trades/*/route.ts`                                    |
| Mainnet manifest          | `deployments/base-mainnet.json`                                         |
| Readiness CLI             | `scripts/check-mainnet-readiness.ts`                                    |

---

## 2. Environment profiles

Two committed templates exist:

- `deploy/testnet.env.example` — Base Sepolia project.
- `deploy/mainnet.env.example` — Base Mainnet read-only project.

Copy the relevant template into the Vercel project settings. Never commit a
filled `.env`.

### Testnet project (`kyrox`)

```dotenv
KYROX_CHAIN_ENV=base-sepolia
NEXT_PUBLIC_CHAIN_ENV=base-sepolia
NEXT_PUBLIC_CHAIN_ID=84532
KYROX_ENVIRONMENT=base-sepolia
KYROX_DEMO_MODE=1
MAINNET_READS_ENABLED=false
MAINNET_WRITES_ENABLED=false
BUILDER_PROOF_ENABLED=false
```

### Mainnet project (`kyrox-mainnet`)

```dotenv
KYROX_CHAIN_ENV=base-mainnet
NEXT_PUBLIC_CHAIN_ENV=base-mainnet
NEXT_PUBLIC_CHAIN_ID=8453
KYROX_ENVIRONMENT=base-mainnet
KYROX_DEMO_MODE=1
MAINNET_READS_ENABLED=true
MAINNET_WRITES_ENABLED=false
BUILDER_PROOF_ENABLED=false
BASE_MAINNET_RPC_URL=<dedicated-server-side-provider>
```

Both projects also need a high-entropy `AUTH_SECRET` (32+ characters), a bare
HTTPS `APP_ORIGIN`, and `NEXT_PUBLIC_APP_URL` set to the same origin.

`KYROX_ENVIRONMENT=base-mainnet` intentionally refuses to open a
database-backed write environment. Read-only mainnet uses the signed preview
session so it needs no PostgreSQL.

---

## 3. Vercel: two projects from one repository

Vercel project settings are **not** stored in a file that Git can switch per
branch. The split is:

- Vercel project **`kyrox`** → the existing Base Sepolia testnet deployment on `main`.
- Vercel project **`kyrox-mainnet`** → the Base Mainnet read-only deployment on `mainnet`.

Both use the same repository, root directory, and build command. Only the branch
and environment variables differ.

### Project settings (both)

| Setting          | Value                                        |
| ---------------- | -------------------------------------------- |
| Root Directory   | `apps/web`                                   |
| Framework Preset | Next.js                                      |
| Install Command  | `cd ../.. && pnpm install --frozen-lockfile` |
| Build Command    | `pnpm build`                                 |
| Output Directory | default (`.next`)                            |
| Node.js Version  | 24.x                                         |

The mainnet project was created with these settings and is live. To redeploy the
current `mainnet` branch manually:

```bash
cd /path/to/kyrox
npx vercel deploy --prod --yes \
  --project kyrox-mainnet \
  --scope tsaifuddin19-9148s-projects
```

The CLI resolves the project by name, so it does not matter which local
`.vercel/project.json` link is active. Never run a bare `npx vercel --prod` from
`apps/web` while it is linked to the testnet project unless you intend to deploy
testnet.

### Push-to-deploy (connected)

Both Vercel projects are connected to `SAIFew/kyrox`:

- `kyrox` → Production Branch `main`.
- `kyrox-mainnet` → Production Branch `mainnet`.

Pushing to `mainnet` starts a production deployment of `kyrox-mainnet`.
Pushing to `main` starts a production deployment of `kyrox`.

Build filtering keeps the environments from cross-deploying:

- `kyrox-mainnet` ignores every ref except `mainnet`.
- `kyrox` ignores the `mainnet` ref and still builds normal preview branches.

The first automatic mainnet deployment was commit `9c4e83f` and completed
successfully.

### Branch discipline

| Branch           | Purpose                   | Deploys to      |
| ---------------- | ------------------------- | --------------- |
| `main`           | Testnet / shared code     | `kyrox`         |
| `mainnet`        | Mainnet read-only release | `kyrox-mainnet` |
| feature branches | PR previews               | preview only    |

Promotion is a PR from `main` into `mainnet` after tests pass. Never merge
mainnet secrets or a mainnet RPC into `main`.

### Domains

- Testnet: keep the existing preview URL, or attach `testnet.<domain>`.
- Mainnet: the default production URL is <https://kyrox-mainnet.vercel.app>.
  Attach `app.<domain>` or `www.<domain>` only after DNS is verified, then update
  `APP_ORIGIN` and `NEXT_PUBLIC_APP_URL` and redeploy.

The repository already documents that `kyrox.io` DNS is misconfigured
(`docs/PREVIEW_DEPLOYMENT.md`). Fix DNS before claiming a custom domain.

---

## 4. Pre-deployment verification

Run locally or in CI with the mainnet environment loaded:

```bash
MAINNET_READS_ENABLED=true \
MAINNET_WRITES_ENABLED=false \
KYROX_CHAIN_ENV=base-mainnet \
NEXT_PUBLIC_CHAIN_ENV=base-mainnet \
BASE_MAINNET_RPC_URL=https://<dedicated-rpc> \
pnpm mainnet:check
```

The command fails on:

- a non-mainnet chain label;
- writes enabled;
- signing material in the environment;
- a missing or wrong-chain RPC;
- a manifest that is not `read-only` with `signerConfigured: false`.

Then run the repository gates:

```bash
pnpm typecheck
pnpm test
pnpm build
cd packages/contracts && forge test
cd ../.. && BASE_MAINNET_RPC_URL=https://... pnpm mainnet:rehearse
```

`pnpm mainnet:rehearse` is a local fork simulation only. It never broadcasts and
never uses a signing key.

### Post-deployment checks

| Check                                                                          | Expected                                                             |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| `GET /api/healthz`                                                             | `200`, `ok: true`                                                    |
| `GET /api/readyz`                                                              | `200` after the signed-secret and bounded RPC probe                  |
| `GET /api/status`                                                              | chain 8453 checks, writes `not-configured`, contracts `not-deployed` |
| `GET /mainnet`                                                                 | read-only console renders                                            |
| `GET /api/mainnet/balances?address=0x000000000000000000000000000000000000dEaD` | `200` with `chainId: 8453` and verified balances                     |
| `POST /api/trades/prepare`                                                     | `403 mainnet_read_only`                                              |
| `POST /api/trades/execute`                                                     | `403 mainnet_read_only`                                              |
| `POST /api/trades/submitted`                                                   | `403 mainnet_read_only`                                              |
| Wallet connect                                                                 | offers Base Mainnet (8453); no transaction prompt                    |

Save a screenshot/walkthrough of `/mainnet` and the status page as handoff
evidence. Do not include a wallet address that identifies a real person without
consent.

---

## 5. Handoff checklist mapping

| #   | Handoff step                                           | Status in this repository                                                                       |
| --- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| 1   | Separate testnet/mainnet environment configs           | Done: `deploy/testnet.env.example`, `deploy/mainnet.env.example`, chain profiles.               |
| 2   | Wallet connection and wrong-network handling           | Done: chain-aware wallet switch, Base Mainnet target.                                           |
| 3   | Read ETH and supported token balances on Sepolia       | Existing testnet balances remain; mainnet reads are separate.                                   |
| 4   | Test attribution encoder against documented vectors    | Done: `packages/protocol/test/erc8021.test.ts` matches the exact vector.                        |
| 5   | Send a Sepolia proof transaction with test ETH         | Not performed here; requires a funded Sepolia wallet and owner-approved proof scope.            |
| 6   | Verify attribution with Base tooling                   | Blocked on the official Builder Circle process; encoding is not verification.                   |
| 7   | Audit token addresses, decimals, RPCs, secrets         | Done in code, `pnpm mainnet:check`, and `pnpm scan:secrets`; owner should re-run before launch. |
| 8   | Deploy backend/frontend in mainnet read mode           | Done: <https://kyrox-mainnet.vercel.app>; evidence in `docs/MAINNET_DEPLOYMENT_EVIDENCE.md`.    |
| 9   | Request owner approval for mainnet gas/assets/proof tx | Not requested; no mainnet write is in scope.                                                    |
| 10  | Enable a single approved mainnet transaction           | Deliberately not implemented. Writes are a hard gate.                                           |
| 11  | Check Builder Circle submission requirements           | Blocked on `bc_...` code and the current dashboard process.                                     |

---

## 6. Owner approval request template

Use this before any mainnet transaction, including a self-transfer proof:

```text
MAINNET APPROVAL REQUEST
Application: KYROX
Purpose: __________
Chain: Base Mainnet (8453)
Token symbol + verified contract: __________
Amount and estimated USD value: __________
Expected gas cost and maximum spend: __________
Wallet / destination / spender: __________
Transaction type and risks: __________
BaseScan or official contract reference: __________
Requested approval: __________
```

No approval has been requested or granted for this read-only release because no
mainnet transaction is proposed.

---

## 7. Rollback

1. In Vercel, promote the previous healthy deployment of `kyrox-mainnet`.
2. If the issue is configuration-only, set `MAINNET_READS_ENABLED=false` and
   redeploy. The app stays up and the balance panel reports reads disabled.
3. If the issue is code, revert on `mainnet` or point Production back to `main`.
4. Never "fix" a mainnet incident by enabling writes or adding a signer.

---

## 8. Known limitations

- No KYROX contract, exchange, or token suite is deployed on Base Mainnet.
- Market data and demo balances are simulated; only the `/mainnet` balance panel
  reads real chain state.
- B20 tokenized stocks are not integrated. Issuer addresses, decimals,
  corporate-action multipliers and price sources still need verification.
- No mainnet valuation source is approved for ETH, WETH, cbBTC, AERO or
  VIRTUAL; the UI must not show a USD portfolio total for them.
- Builder Circle attribution is unverified until the official dashboard and
  verification process confirm it.
- Vercel project creation and DNS changes require the owner's account.

---

## 9. Real-money reserve vault upgrade path (ADR-0013)

When promoting Base Mainnet from read-only to real-USDC synthetic stock trading:

1. **External audit & legal review:** Complete an independent smart-contract audit of `KyroxMainnetVault.sol` and `KyroxSyntheticStock.sol`, and obtain legal sign-off for synthetic equity exposure. Record the audit report's SHA-256 hash.
2. **Finalize reviewed addresses:** Replace the remaining zero-address placeholders in `packages/contracts/config/base-mainnet.json` with the deployed Safe (`admin`), `guardian`, and `reserveManager`. Re-check every Chainlink feed against official Chainlink/Coinbase sources immediately before launch. The committed feeds are Coinbase B20 total-return NAV feeds with 8 decimals, a 24-hour heartbeat, and a 0.5% deviation threshold; the vault's 100 bps spread exceeds that deviation. Feeds stop updating on weekends, holidays, and issuer pauses, so trading intentionally halts while stale.
3. **Rehearse on a Base fork (no broadcast, no key):**
   ```bash
   BASE_MAINNET_RPC_URL=https://... pnpm mainnet:rehearse
   ```
   This deploys on a local fork with canonical USDC and live feeds, funds a local reserve, enables one asset, buys, sells, withdraws excess, and checks guardian pause/disable behavior. A stale-feed weekend will fail the trade phase by design.
4. **Dry-run then deploy with hardware wallet or encrypted keystore (never `PRIVATE_KEY`):**
   ```bash
   cd packages/contracts
   KYROX_DEPLOYER_ADDRESS=0x... \
     forge script script/DeployMainnet.s.sol \
       --rpc-url "$BASE_MAINNET_RPC_URL" --account <keystore>
   # After reviewing the simulation, add --broadcast --verify and use --ledger as preferred.
   ```
   The script rejects a missing `KYROX_DEPLOYER_ADDRESS`, checks canonical USDC/sequencer, validates the Safe owners/threshold, verifies exact feed decimals and descriptions, and renounces the deployer's roles.
5. **Fund reserve & verify contracts:** Deposit initial USDC via `RESERVE_MANAGER_ROLE` and verify every contract on BaseScan.
6. **Update `deployments/base-mainnet.json`:** Set `status: "deployed"`, `writesEnabled: true`, `signerConfigured: false`, all verified contract/asset/feed addresses, and `ownerApproval: { approver, approvedAt, auditReportSha256, adrRef: "ADR-0013" }`. Never put a private key or signer in this manifest.
7. **Run the fail-closed readiness gate before enabling `MAINNET_WRITES_ENABLED=true`:**
   ```bash
   KYROX_CHAIN_ENV=base-mainnet NEXT_PUBLIC_CHAIN_ENV=base-mainnet \
   MAINNET_READS_ENABLED=true MAINNET_WRITES_ENABLED=true \
   BASE_MAINNET_RPC_URL=https://... \
   KYROX_MAINNET_AUDIT_REPORT_PATH=/secure/path/audit-report.pdf \
   pnpm mainnet:check
   ```
   The gate now also verifies the audit report hash, the approved deployment config, vault USDC/sequencer, Safe admin role, every listed asset/feed/decimals, and paused state on chain.
8. **Enable buys per asset from the Safe:** Call `setBuyEnabled(stock, true)` only after the reserve covers required collateral. Start with one asset and small caps. Daily volume limits apply to buys only; sells keep a per-trade cap so holders can always exit in chunks.
9. **Failed feed procedure:** Guardian disables buys. Admin Safe calls `setAssetFeed(stock, replacement)` only while buys are disabled, after re-verifying the replacement feed. Holders can then sell against the healthy feed.
10. **Post-activation smoke:** Run `pnpm verify:live` and confirm `/mainnet`, `/api/mainnet/vault`, buy preparation, signed wallet execution, and BaseScan receipts against the approved limits.
