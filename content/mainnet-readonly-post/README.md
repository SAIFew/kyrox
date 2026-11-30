# KYROX — Base Mainnet reads are live (29 Nov 2026)

**Concept:** lead with what works. KYROX reads real Base Mainnet balances for
any public address, verified server-side. The read-only boundary is framed as a
safety feature ("read-only by design"), not an error page.

The earlier draft led with `Writes: 403`, which read like an outage. This version
leads with **"Base Mainnet. Reads are live."** and keeps only positive proof:
a `200 OK` read, real balances, and non-custodial assurances.

- **Format:** 1080 × 1350 (4:5, feed-native on X, LinkedIn and Instagram)
- **Render:** [`out/kyrox-mainnet-reads-live-1080x1350.png`](out/kyrox-mainnet-reads-live-1080x1350.png)
- **Source:** [`post.html`](post.html) + [`styles.css`](styles.css)
- **Render command:** `./render.sh` from this directory (uses the repo's Playwright install)

## Verified facts used in the image

Checked against the live deployment on 2026-11-29 at 13:54 UTC, and against
[`docs/MAINNET_DEPLOYMENT_EVIDENCE.md`](../../docs/MAINNET_DEPLOYMENT_EVIDENCE.md):

| Claim                                  | Source                                                            |
| -------------------------------------- | ----------------------------------------------------------------- |
| Chain 8453, `base-mainnet`             | `/api/status`                                                     |
| Balance read returns `200 OK`          | `GET /api/mainnet/balances?address=0x…dEaD`                       |
| Real balances at block `63,850,335`    | live response, 13:54 UTC                                          |
| No signing keys in the project         | `docs/MAINNET_DEPLOYMENT_EVIDENCE.md` §Configuration              |
| Non-custodial, read-only by design     | `docs/MAINNET_READ_ONLY_RUNBOOK.md`                               |
| Market data remains simulated          | `/api/status` → `markets: simulated`                              |
| No KYROX contracts on Base Mainnet     | `/api/status` → `contracts: not-deployed`                         |

The balance sample uses `0x000000000000000000000000000000000000dEaD`, a public
burn address. It is labelled as a sample so nobody reads it as a KYROX treasury.
Amounts are truncated to 6 decimal places for layout; they are a snapshot, not a
live feed.

The `403 mainnet_read_only` guard still exists and is still verified. It is
intentionally not the subject of this post — a giant 403 reads as a broken site,
not a shipped one.

## Primary caption (X)

> Base Mainnet. Reads are live.
>
> Enter any public address and read real on-chain balances — ETH, USDC, WETH, cbBTC, AERO, VIRTUAL — straight from Base.
>
> Non-custodial. No signing keys. Read-only by design.
>
> Real balances. Simulated market data.
>
> kyrox-mainnet.vercel.app

Optional reply:

> What's real in this release: chain identity, token decimals, and balances read over JSON-RPC.
>
> What's still simulated: market data. It stays labelled that way until a real publication path ships.

## LinkedIn caption

> KYROX reads are live on Base Mainnet.
>
> Anyone can enter a public address and get real on-chain balances — ETH, USDC, WETH, cbBTC, AERO and VIRTUAL — read directly from Base. The server verifies chain 8453 and each token's decimals before returning a number.
>
> The release is non-custodial and read-only by design: no signing keys, no custody, no transaction broadcast.
>
> Real balances. Simulated market data, clearly labelled.
>
> kyrox-mainnet.vercel.app

## Alt text

> Dark technical poster headlined "Base Mainnet. Reads are live." A live panel shows GET /api/mainnet/balances returning 200 OK, the word LIVE in mint, and the text "Real balances, straight from Base." A row lists "Real balances, non-custodial, no signing keys, read-only by design." Below, a sample read lists ETH, USDC, WETH, cbBTC, AERO and VIRTUAL balances at block 63,850,335, sampled from a public burn address. Footer: kyrox-mainnet.vercel.app.

## Notes

- Keep "Real balances. Simulated market data." — the distinction is the point.
- Avoid leading with status codes or guard errors in the artwork. They are proof
  for a reply or a docs page, not the hook.
- If the deployment's read path changes, re-run the render and update the
  evidence table before posting.
