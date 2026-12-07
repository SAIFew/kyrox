# Security Policy

## Scope & Experimental Status

**KYROX is an experimental, pre-audit system. Base Sepolia is a testnet; Base Mainnet is a read-only production surface plus the ADR-0013 reserve-vault implementation, which is not activated.**

- **No Mainnet Execution or Real Funds:** No KYROX vault or token suite is deployed on Base Mainnet. `deployments/base-mainnet.json` remains `"status": "read-only"` with `writesEnabled: false`, and `MAINNET_WRITES_ENABLED=true` is rejected unless the deployed, audited, owner-approved manifest and on-chain preflight gates pass. Base Mainnet (`chainId: 8453`) is otherwise accessed read-only to read public Chainlink reference feeds and balances ([ADR-0006](docs/adr/0006-environment-isolation.md), [ADR-0013](docs/adr/0013-base-mainnet-reserve-vault-and-write-gate.md)).
- **No Independent Security Audit:** Neither the Solidity contracts (`packages/contracts/`, `services/mcp-server/contracts/MockStock.sol`), the TypeScript services (`apps/*`, `packages/*`, `services/*`), nor the Python MCP server (`services/mcp-server/`) have undergone an external security audit. Do not use any component of this repository with real funds or mainnet keys until the ADR-0013 audit and owner-approval gates are complete.

## Mandatory Non-Custodial & Key-Safety Invariants

1. **Never Submit or Store Private Keys or Seed Phrases:** Never enter, commit, log, or transmit private keys, seed phrases, mnemonics, recovery codes, wallet passwords, or live API secrets in `.env` files, tool arguments, GitHub Issues, Pull Requests, or logs.
2. **External Wallet Signing Only:**
   - Neither the consumer application (`apps/web`, `services/trade-intent`, `services/price`) nor the Python MCP server (`services/mcp-server`) holds private keys, signs transactions, or broadcasts transactions on-chain.
   - All write flows prepare **unsigned** transaction intents or calldata for explicit human review and signing in an external wallet.
3. **Separated Policy Surfaces ([ADR-0011](docs/adr/0011-unified-monorepo-and-policy-surface-separation.md)):**
   - **Consumer Exchange Policy (`packages/core`):** Enforces deterministic USDC notional limits (`1` to `1,000 tUSDC` per trade, `5,000 tUSDC` daily limit), asset allowlisting (`tAAPL`, `tNVDA`, `tMSFT`, `tGOOGL`, `tAMZN`, `tTSLA`, `tMETA`), oracle freshness (`sourceUpdatedAt` provenance), price bands, and pause checks.
   - **Consumer Assistant Boundary (`services/agent`, [ADR-0005](docs/adr/0005-agent-tool-boundary.md)):** Restricted strictly to read and quote operations; it cannot prepare, sign, or submit transactions.
   - **Developer Python MCP Policy (`services/mcp-server/tools/policy.py`):** Enforces a `50`-token per-transfer ceiling, the `tAAPL`/`tNVDA`/`tMSFT`/`tGOOGL`/`tAMZN`/`tTSLA`/`tMETA` allowlist, Base Sepolia chain ID (`84532`), `requires_human_approval: true`, and fail-closed redacted JSONL audit logging. See [services/mcp-server/SECURITY.md](services/mcp-server/SECURITY.md) for Python MCP package specifics.
4. **Point-in-Time Simulation & Quote Caveats:** Any EVM dry run (`eth_call`, `eth_estimateGas`) or quote validation reflects state at a single block/timestamp and is not a guarantee that a transaction signed later will succeed.
5. **Mainnet Vault Gates:** `KyroxMainnetVault` settles only in canonical USDC, reads only Chainlink feeds behind the Base sequencer uptime check, requires fresh in-band prices for state-changing solvency checks, and never holds a server-side signer. Mainnet trade preparation is allowed only when the app itself is Mainnet, the write gate is active, and the on-chain vault/Safe/asset/feed/risk preflight matches the approved manifest. Sells do not consume the daily buy allowance. A failed feed can be replaced only by the admin Safe while buys are disabled.

## Reporting a Vulnerability

If you discover a security vulnerability in any KYROX component:

- **Do not post public exploit details** or sensitive data in a public GitHub Issue or discussion.
- Report the vulnerability privately via **GitHub Private Vulnerability Reporting** (**Security → Advisories → Report a vulnerability** on the repository).
- Include the affected component path (`apps/web`, `packages/contracts`, `packages/core`, `services/price`, `services/trade-intent`, `services/mcp-server`, etc.), exact reproduction steps on Base Sepolia or local Anvil/mock fixtures, and the potential impact.
- Non-security, reproducible bugs may use the [bug report form](.github/ISSUE_TEMPLATE/bug_report.yml). Contribution reward eligibility and amounts are defined separately in [BOUNTY.md](BOUNTY.md); this security policy does not create or modify a reward obligation.
- The web application binds wallet sign-in challenges to the canonical `APP_ORIGIN` and rejects cross-origin mutations. Production live mode fails closed when `APP_ORIGIN` is missing or insecure; readiness endpoints never expose configuration or dependency secrets.
