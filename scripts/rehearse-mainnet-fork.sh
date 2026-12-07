#!/usr/bin/env bash
# Non-broadcast Base Mainnet fork rehearsal for the KYROX reserve vault.
#
# This script NEVER signs or sends a transaction to Base Mainnet. It deploys and
# trades only inside a local fork simulation. Do not add --broadcast, --account,
# --ledger, --private-key, or any signing option to this script.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
RPC="${BASE_MAINNET_RPC_URL:-}"

if [ -z "$RPC" ]; then
  echo "BASE_MAINNET_RPC_URL is required (read-only upstream for the fork)." >&2
  exit 2
fi
case "$RPC" in
  https://*|http://127.0.0.1:*|http://localhost:*) ;;
  *)
    echo "BASE_MAINNET_RPC_URL must use HTTPS (or loopback HTTP for point-in-time testing)." >&2
    exit 2
    ;;
esac
if printf '%s' "$RPC" | grep -Eq '://[^/]*@'; then
  echo "Embedding RPC credentials in the URL is not supported." >&2
  exit 2
fi

CHAIN_ID="$(cast chain-id --rpc-url "$RPC")"
if [ "$CHAIN_ID" != "8453" ]; then
  echo "RPC reports chain $CHAIN_ID; Base Mainnet (8453) is required." >&2
  exit 1
fi

BLOCK="${KYROX_MAINNET_FORK_BLOCK:-$(cast block-number --rpc-url "$RPC")}"
if ! printf '%s' "$BLOCK" | grep -Eq '^[0-9]+$'; then
  echo "KYROX_MAINNET_FORK_BLOCK must be a decimal block number." >&2
  exit 2
fi

echo "Rehearsing KYROX mainnet deployment on a local fork of Base block $BLOCK."
echo "No transaction will be broadcast. No wallet or signing key is used."

cd "$ROOT/packages/contracts"
env -u PRIVATE_KEY \
  -u DEPLOYER_PRIVATE_KEY \
  -u MNEMONIC \
  -u SEED_PHRASE \
  forge script script/RehearseMainnet.s.sol:RehearseMainnet \
  --sig "rehearse()" \
  --rpc-url "$RPC" \
  --fork-block-number "$BLOCK"
