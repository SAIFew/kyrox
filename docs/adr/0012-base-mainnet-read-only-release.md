# ADR-0012: Base Mainnet read-only release and two-project deployment split

- **Status:** Accepted
- **Date:** 2026-11-29
- **Phase:** Mainnet handoff

## Context

The Base testnet-to-mainnet handoff requires a production release with real
wallet data, optional ERC-8021 attribution, deployment verification, and an
explicit owner approval gate before any real asset moves.

KYROX has no exchange or token suite deployed on Base Mainnet. Its writable
product path (fixed-reference-price mint/burn exchange, test stocks, test USDC)
exists only on Base Sepolia/local Anvil. Presenting the testnet write path on
Base Mainnet would be unsafe and misleading.

At the same time, content creators need two stable environments: a testnet build
for product stories and a mainnet build for the production narrative.

## Decision

1. Add a first-class Base Mainnet **read-only** deployment mode.
   - Chain id `8453`, `basescan.org`, server-side RPC only.
   - No signer, transaction preparation, gas estimation, approval, swap, or
     broadcast path.
   - `MAINNET_WRITES_ENABLED=true` is a startup error.
2. Keep Base Sepolia as the only writable product chain.
3. Read real mainnet balances through JSON-RPC for any public address:
   - verified addresses and decimals for ETH, USDC, WETH, cbBTC, AERO, VIRTUAL;
   - on-chain `decimals()` is checked before a balance is shown;
   - only USDC carries a 1:1 USD value; other assets are quantities only.
4. Keep market data and the demo portfolio simulated and labelled in the
   mainnet build. Real balances are a separate surface at `/mainnet`.
5. Add an ERC-8021 schema-0 encoder and the documented test vector. Encoding is
   explicitly not verification and is not wired to any transaction.
6. Deploy two Vercel projects from one repository:
   - `kyrox-testnet` from `main`;
   - `kyrox-mainnet` from `mainnet`.
     Project environment variables and production branches are the isolation
     boundary because Vercel project settings are not branch-aware files.
7. Add `pnpm mainnet:check` as a fail-closed configuration gate.

## Consequences

- The mainnet URL is honest: it is a production read-only release, not a live
  exchange.
- Creators can record the full simulated product on testnet and the real
  mainnet balance/attribution surfaces on mainnet without a fake write path.
- Two Vercel projects and two sets of secrets must be maintained.
- Enabling a single approved mainnet transaction later requires a new ADR, a
  reviewed signer/broadcast path, and written owner approval. Flipping a flag is
  not sufficient by design.
- B20 tokenized stocks remain out of scope until issuer contracts, decimals,
  corporate-action multipliers, and prices are verified.

## Alternatives considered

- **Deploy the existing testnet app to mainnet with writes.** Rejected: the
  contracts do not exist on mainnet and real funds would be at risk.
- **One Vercel project with a runtime chain switch.** Rejected: too easy to
  present testnet state as mainnet and to leak the wrong secrets.
- **Fabricate USD valuations for all mainnet assets.** Rejected: no approved
  timestamped price source exists for the volatile assets.
- **Treat an encoded suffix as Builder Circle verification.** Rejected: the
  handoff states attribution recognition must be confirmed by official tooling.
