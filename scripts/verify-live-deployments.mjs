/**
 * Live deployment smoke test for the two public KYROX environments.
 *
 * Read-only: it never sends funds, signs, or approves anything. The only POST
 * calls assert that trade mutations are refused on the mainnet deployment.
 *
 * Usage:
 *   pnpm verify:live
 *   MAINNET_URL=https://... TESTNET_URL=https://... pnpm verify:live
 */

const MAINNET = (process.env["MAINNET_URL"] ?? "https://kyrox-mainnet.vercel.app").replace(
  /\/$/,
  "",
);
const TESTNET = (process.env["TESTNET_URL"] ?? "https://kyrox-dun.vercel.app").replace(/\/$/, "");
const SAMPLE_ADDRESS = "0x000000000000000000000000000000000000dEaD";

const checks = [];

async function jsonFetch(url, init) {
  const response = await fetch(url, {
    ...init,
    headers: { accept: "application/json", ...init?.headers },
    signal: AbortSignal.timeout(20_000),
  });
  const text = await response.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = { raw: text.slice(0, 200) };
  }
  return { status: response.status, body };
}

function record(id, ok, detail) {
  checks.push({ id, ok, detail });
}

async function main() {
  const health = await jsonFetch(`${MAINNET}/api/healthz`);
  record(
    "mainnet-healthz",
    health.status === 200 && health.body.status === "ok",
    `HTTP ${health.status}`,
  );

  const ready = await jsonFetch(`${MAINNET}/api/readyz`);
  record(
    "mainnet-readyz",
    ready.status === 200 && ready.body.status === "ready",
    `HTTP ${ready.status}`,
  );

  const status = await jsonFetch(`${MAINNET}/api/status`);
  const env = status.body.environment ?? {};
  record(
    "mainnet-chain",
    status.status === 200 &&
      env.mode === "base-mainnet" &&
      env.chainId === 8453 &&
      env.readOnly === true,
    `mode=${env.mode} chainId=${env.chainId}`,
  );
  record("mainnet-reads-enabled", env.mainnetReads === true, `mainnetReads=${env.mainnetReads}`);
  const rpc = (status.body.checks ?? []).find((check) => check.id === "mainnet-rpc");
  record("mainnet-rpc", rpc?.status === "operational", `status=${rpc?.status}`);
  const writes = (status.body.checks ?? []).find((check) => check.id === "writes");
  record(
    "mainnet-writes-disabled",
    writes?.status === "not-configured",
    `status=${writes?.status}`,
  );

  const balances = await jsonFetch(`${MAINNET}/api/mainnet/balances?address=${SAMPLE_ADDRESS}`);
  const symbols = (balances.body.balances ?? []).map((balance) => balance.symbol);
  record(
    "mainnet-balances",
    balances.status === 200 &&
      balances.body.chainId === 8453 &&
      symbols.includes("ETH") &&
      symbols.includes("USDC"),
    `HTTP ${balances.status}, assets=${symbols.join(",")}`,
  );

  const prepare = await jsonFetch(`${MAINNET}/api/trades/prepare`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: MAINNET },
    body: "{}",
  });
  record(
    "mainnet-write-guard",
    prepare.status === 403 && prepare.body.code === "mainnet_read_only",
    `HTTP ${prepare.status}, code=${prepare.body.code}`,
  );

  const vault = await jsonFetch(`${MAINNET}/api/mainnet/vault`);
  record(
    "mainnet-vault-status",
    vault.status === 200 &&
      vault.body.chainId === 8453 &&
      vault.body.deployed === false &&
      vault.body.writesActive === false &&
      Array.isArray(vault.body.readinessReasons) &&
      vault.body.readinessReasons.length > 0,
    `HTTP ${vault.status}, deployed=${vault.body.deployed}, writesActive=${vault.body.writesActive}`,
  );

  const vaultPrepare = await jsonFetch(`${MAINNET}/api/mainnet/trades/prepare`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: MAINNET },
    body: JSON.stringify({
      side: "buy",
      symbol: "kAAPL",
      amountIn: "100000000",
      slippageBps: 50,
    }),
  });
  record(
    "mainnet-vault-write-guard",
    vaultPrepare.status === 403 && vaultPrepare.body.code === "mainnet_read_only",
    `HTTP ${vaultPrepare.status}, code=${vaultPrepare.body.code}`,
  );

  const testnet = await jsonFetch(`${TESTNET}/api/status`);
  const testEnv = testnet.body.environment ?? {};
  record(
    "testnet-chain",
    testnet.status === 200 && testEnv.chainId === 84532,
    `mode=${testEnv.mode} chainId=${testEnv.chainId}`,
  );

  const testnetReads = await jsonFetch(`${TESTNET}/api/mainnet/balances?address=${SAMPLE_ADDRESS}`);
  record(
    "testnet-mainnet-reads-off",
    testnetReads.status === 503 && testnetReads.body.code === "mainnet_reads_disabled",
    `HTTP ${testnetReads.status}, code=${testnetReads.body.code}`,
  );

  const page = await fetch(`${MAINNET}/mainnet`, { signal: AbortSignal.timeout(20_000) });
  const html = await page.text();
  record(
    "mainnet-page",
    page.status === 200 && html.includes("ERC-8021 suffix encoder"),
    `HTTP ${page.status}`,
  );

  const failed = checks.filter((check) => !check.ok);
  console.log(
    JSON.stringify(
      { ok: failed.length === 0, mainnet: MAINNET, testnet: TESTNET, checks },
      null,
      2,
    ),
  );
  if (failed.length > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(
    JSON.stringify({ ok: false, error: error instanceof Error ? error.message : "failed" }),
  );
  process.exitCode = 1;
});
