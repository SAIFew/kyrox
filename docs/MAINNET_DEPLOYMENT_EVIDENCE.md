# Base Mainnet read-only deployment evidence

> **Historical evidence (2026-11-29).** This records the initial read-only web
> deployment. ADR-0013 reserve-vault code, its fail-closed write gate, and the
> non-broadcast fork rehearsal were added later. No vault is deployed and the
> release remains read-only; current state is checked with `pnpm verify:live`,
> `GET /api/mainnet/vault`, and `pnpm mainnet:check`.

- **Date:** 2026-11-29
- **Branch:** `mainnet`
- **Pull request:** <https://github.com/SAIFew/kyrox/pull/4>
- **Live URL:** <https://kyrox-mainnet.vercel.app>
- **Vercel project:** `kyrox-mainnet` (`prj_WnmCw4FW134ckA8zv81oNJG94qck`)
- **Vercel team:** `tsaifuddin19-9148s-projects`
- **Chain:** Base Mainnet `8453` / `0x2105`
- **Explorer:** <https://basescan.org>

## Configuration

| Variable                 | Value                                                    |
| ------------------------ | -------------------------------------------------------- |
| `KYROX_CHAIN_ENV`        | `base-mainnet`                                           |
| `NEXT_PUBLIC_CHAIN_ENV`  | `base-mainnet`                                           |
| `NEXT_PUBLIC_CHAIN_ID`   | `8453`                                                   |
| `KYROX_ENVIRONMENT`      | `base-mainnet`                                           |
| `KYROX_DEMO_MODE`        | `1`                                                      |
| `MAINNET_READS_ENABLED`  | `true`                                                   |
| `MAINNET_WRITES_ENABLED` | `false`                                                  |
| `BUILDER_PROOF_ENABLED`  | `false`                                                  |
| `BASE_MAINNET_RPC_URL`   | server-side only (public fallback during initial deploy) |
| `APP_ORIGIN`             | `https://kyrox-mainnet.vercel.app`                       |
| `AUTH_SECRET`            | generated 48-byte secret, stored in Vercel only          |

No private key, seed phrase, mnemonic, deployer key, or funded wallet is present
in the project. Deployment protection (Vercel SSO) is disabled because the site
is intentionally public and read-only.

## Verified checks

### Health

```text
GET /api/healthz -> 200 {"status":"ok"}
```

### Status

```text
mode: base-mainnet
chainId: 8453
mainnetReads: true
checks:
  web: operational
  chain: operational
  writes: not-configured
  contracts: not-deployed
  markets: simulated
  database: not-configured
  mainnet-rpc: operational
  agent: operational
  indexer: not-running
  publication: not-configured
```

### Real balance read

`GET /api/mainnet/balances?address=0x000000000000000000000000000000000000dEaD`
is a public burn address used only as a read sample. No ownership is implied.

```text
chainId: 8453
block: 63741791
ETH:     4.6126544231170555
USDC:    26162.914481
WETH:    4.033480486550710814
cbBTC:   0.00009703
AERO:    2001.26096107243971563
VIRTUAL: 3.342214264577252404
```

The server verifies the RPC chain id and each token's on-chain `decimals()`
before returning a balance. Only USDC is treated as 1:1 USD.

### Write guard

```text
POST /api/trades/prepare
Origin: https://kyrox-mainnet.vercel.app
-> 403
{"error":"Base Mainnet is read-only in this release. No transaction is prepared, signed, or broadcast.","code":"mainnet_read_only"}
```

### Auth origin

```text
POST /api/auth/nonce
Origin: https://kyrox-mainnet.vercel.app
address: 0x000000000000000000000000000000000000dEaD
-> 200, demo challenge issued
```

This confirms `APP_ORIGIN` and the exact-origin mutation policy work on the
deployed host.

## What was not done

- No mainnet transaction was prepared, signed, estimated, or broadcast.
- No real ETH, USDC, or other token was requested, bought, bridged, spent, or
  moved.
- No KYROX contract is deployed on Base Mainnet.
- No Builder Circle proof transaction was sent and no attribution is claimed.

## Continuous deployment

Both Vercel projects are connected to `SAIFew/kyrox`:

- `kyrox-mainnet` builds only from `mainnet`.
- `kyrox` builds from `main` and ignores the `mainnet` ref.

The first automatic mainnet deployment (`9c4e83f`) completed successfully and
was promoted to <https://kyrox-mainnet.vercel.app>.

## Reproduction

```bash
# Repeatable live smoke test (health, chain identity, balances, write guard,
# testnet isolation and page render).
pnpm verify:live

curl -s https://kyrox-mainnet.vercel.app/api/status
curl -s "https://kyrox-mainnet.vercel.app/api/mainnet/balances?address=0x000000000000000000000000000000000000dEaD"
curl -s -o /dev/null -w '%{http_code}\n' \
  -X POST \
  -H 'Origin: https://kyrox-mainnet.vercel.app' \
  -H 'Content-Type: application/json' \
  --data '{}' \
  https://kyrox-mainnet.vercel.app/api/trades/prepare
```

## Browser verification (headless Chromium, 2026-11-29)

Mainnet:

- `/mainnet` title: `Base Mainnet read-only · KYROX`.
- ERC-8021 documented vector renders exactly
  `62635f63347a716f656f760b0080218021802180218021802180218021`.
- Balance form renders ETH, USDC, WETH, cbBTC, AERO, VIRTUAL after a live read.
- Landing page shows the read-only banner and `BASE MAINNET · READ-ONLY` chip.
- No page errors and no console errors.

Testnet:

- `/`, `/markets`, `/mainnet`, `/status` all render with `DEMO · SIMULATED`.
- No mainnet banner on the testnet site.
- No page errors and no console errors.
