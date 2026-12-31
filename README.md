# Xetlo

**Catch Stellar deposit crediting bugs before release.**

Xetlo is an open-source testing toolkit for developers building Stellar wallets, fintech apps and payment products. It checks the application's own crediting logic after payment arrival, not the payment network itself.

Payment detection is only the first step. An app still has to identify the customer, credit the correct amount and asset, and avoid counting a payment twice. A successful Stellar transaction cannot establish that the app's internal customer balance is correct.

[Live demo](https://xetlo.vercel.app/) · [Try the replay](https://xetlo.vercel.app/#demo) · [Download toolkit](https://xetlo.vercel.app/xetlo-source.zip) · [MIT license](LICENSE)

## Try Xetlo in 60 seconds

1. Open the [Public USDC replay](https://xetlo.vercel.app/#demo). Two successful payment operations share a transaction hash. A faulty rule records 102.55 USDC; 0.93 USDC is missing from the simulated balance. Choose **Operation ID** to see the full 103.48 USDC. **Reset replay** restores the default example.
2. Inspect [the real public payment records](https://stellar.expert/explorer/public/tx/716696d9565e3d993f35c90078128022ec1a97d406faf97a1d911f07df597011). Select Testnet XLM separately for [the project-created Stellar testnet proof](https://stellar.expert/explorer/testnet/tx/acddeff624bcca215984d2016b92eaeebb4d734d472fb3463a5222ad0ce63856). The customer credits in both examples are simulated.
3. In **Docs**, open Reference test suite to inspect 12 cases or Browser staging test to run Correct, Faulty and Blind. The built-in Connect sample sends two synthetic XLM payment events and repeats the first. The expected result is two credits.
4. Reproduce locally with the commands below, then compare the [independent SQLite pass](proof/PASS.png) and [wrong-amount failure](proof/FAIL.png).

![Xetlo replay with a simulated missing USDC credit and explicit reset](artifacts/screenshots/replay-accessibility-desktop.png)

## Run it locally

Requires Node.js 22 or newer. Clone this repository or extract the toolkit ZIP, then open the project directory. There is no package installation, API key or wallet setup required for the bundled tests.

```sh
node check.js --demo
node check.js
npm test
node scripts/serve.js
```

Open http://127.0.0.1:4173/ for the interactive local demo.

- `node check.js --demo` reproduces the reference result and the expected negative-control failure. A successful demo exits 0.
- `node check.js` runs all 12 reference cases.
- `npm test` runs the 95 automated assertions.
- `node scripts/serve.js` starts the local web interface.

**Verified in this revision:** 95/95 automated tests passed, 12/12 reference cases passed and the deliberately faulty hash-only adapter failed the expected case. See the [test log](proof/tests.log), [build report](proof/build.log) and [review guide](REVIEW.md). The built-in Connect fixture has reproducible inputs and outcomes; actual staging runs use fresh identifiers to isolate credits.

## What gets tested

The toolkit compares expected results with the credit records produced by a local adapter or reported by a disposable staging endpoint. It reports missing, duplicate, misattributed or incorrect credits using the operation ID, customer, amount and asset. Matching the total alone is insufficient.

A local handler test records entries in a disposable journal. The optional browser staging check requires the app to implement the documented test HTTP interface. It checks sequential synthetic delivery, not production reliability or an independent live integration. See [the local adapter interface](#adapter-interface-recorded-entries-not-claimed-outcomes) and [staging HTTP interface](#proposed-http-adapter-interface) to connect a test handler.

The payment evidence is real, the example customer balances and staging events are simulated, and no real funds move during testing. Xetlo does not replace payment infrastructure or guarantee production accounting correctness.

## Review the flow

Start with `node scripts/serve.js` and visit http://127.0.0.1:4173/. The page opens on recorded Public USDC payments. The simulated hash-only handler skips 0.93 USDC. Choose **Operation ID** to credit both operations for 103.48 USDC. **Reset replay** returns to Public USDC and the transaction-hash rule. Select Testnet XLM separately for the project-created testnet proof. Evidence shows the payment records and simulated credit in separate panels.

The bundled payments are recorded Horizon data. The working Horizon import and live Soroban preview make read-only queries. The deposit-handler test uses synthetic payments. The browser sample and localhost Node.js handler work today. A team's staging app must implement the proposed HTTP interface before Xetlo can check its reported credits.

## Connect your app

Run `node scripts/serve.js` and open http://127.0.0.1:4173/#connect. No install or keys needed. **Run sample test** runs an in-browser demo with fixed synthetic fixture connect-v1. Repeating the same sample produces identical inputs and results; real staging requests retain fresh identifiers. Correct stores each operation once (PASS). Faulty deduplicates by transaction hash and skips 0.93 XLM (FAIL). Blind appends all deliveries and duplicates operation 1 (FAIL). Expand the inspector to see three POSTs and one GET with their responses.

For a real HTTP round trip, start `node sample-handler.cjs` in a second terminal. Use `http://127.0.0.1:3000` and check the staging confirmation. The copyable Node.js example is generated from [sample-handler.cjs](sample-handler.cjs). It keeps disposable records in memory until stopped. The marked faulty alternative uses `tx_hash` as the key. Set XETLO_ORIGIN to your exact page origin if different. Use only disposable endpoints and synthetic data. Never enter production URLs, secrets or API keys. Remote URLs require HTTPS. Plain HTTP is limited to localhost and 127.0.0.1.

### Proposed HTTP adapter interface

1. For a staging check, the browser creates a fresh random run_id and tx_hash, then sends three sequential JSON POSTs to `{base}/test/deposit-event`. They share the hash and customer. The second has a distinct operation_id and amount "0.93". The third repeats the first byte for byte, including run_id and operation_id. A key of (run_id, operation_id) isolates repeated runs. The first body has this shape.

```json
{"run_id":"<random run>","tx_hash":"<64 hex characters>","operation_id":"<decimal ID>","customer_ref":"customer-42","amount":"102.55","asset_code":"XLM","asset_issuer":null,"memo":"customer-42","network":"testnet","synthetic":true}
```

2. Acknowledge each POST with a 2xx JSON or empty response after processing. Isolate writes and reads by run_id. Expose actual disposable credits via `GET {base}/test/credits?run_id={run_id}`. Return `{"run_id":"<same run>","credits":[...]}` or a bare array scoped to the run. Each row requires strings for operation_id, tx_hash, customer_ref, amount and asset_code. Keep decimal amounts and IDs as strings to avoid rounding.
3. PASS requires exactly two rows in any order, one matching native XLM credit per distinct operation and no extras. Zero credits is a FAIL. A connection, schema or run mismatch yields “Could not verify”. Each step times out after 10 seconds. No polling or automatic transport retries. The deliberate third delivery tests sequential redelivery. If your service queues writes, wait for them before acknowledging. The result depends on what the endpoint reports. Independent staging integration remains unverified.

Answer OPTIONS preflight with 204 and include these response headers on OPTIONS, POST and GET, including error responses. Replace the origin with the page's exact scheme, hostname and port.

```http
Access-Control-Allow-Origin: http://127.0.0.1:4173
Access-Control-Allow-Methods: POST, GET, OPTIONS
Access-Control-Allow-Headers: Content-Type
```

## Review and test

Run `npm run build` and `npm test` from the extracted project with Node.js 22+. Tests use local mocks, snapshots and a disposable localhost handler. Live Horizon import and Soroban reads need network access. On managed networks, Node 24 may need `--use-env-proxy --use-system-ca` for online commands. Regenerate the web download with `python3 scripts/pack-source.py` after source changes.

### Optional browser regression checks

Start the site and Node sample in two terminals using the commands above. With Python Playwright and Chromium available, run `python3 scripts/browser-check.py`. Add `--live` to check both networks and load two pages of testnet events. Live checks need connectivity, the original transaction within Horizon history and recent transfers. Testnet resets may change those conditions. The regular Node suite has no package dependencies. For the accessibility regression checks, optionally install Python Playwright and Chromium, then run `python3 scripts/accessibility-check.py`. Pass `--chromium /path/to/chromium` when using a system browser. This checks actual browser touch targets, both themes, reset behavior, deterministic samples, motion recovery and missing media/data fallbacks locally.

If ports are occupied, run the site with `node scripts/serve.js --port 4174` and the sample with `XETLO_PORT=3001 XETLO_ORIGIN=http://127.0.0.1:4174 node sample-handler.cjs`. Pass `--port 4174 --sample-port 3001` to the browser check.

## CLI behavior

Requires Node.js 22 or newer. Extract the ZIP and open its project root.

```sh
node check.js --demo
```

No package install, network connection or keys required. This command compares the reference adapter and deliberately faulty hash-only adapter against the verified public USDC and testnet XLM examples. It exits 0 when the reference succeeds and the deliberately faulty outcome is detected. It does **not** submit any transaction.

| Input | Reference: operation ID | Negative control: transaction hash |
|---|---:|---:|
| Payment 1 | 102.55 credited | 102.55 credited |
| Payment 2 | 0.93 credited | skipped |
| Total recorded | 103.48 | 102.55 |
| Verdict | PASS | FAIL: HASH_COLLISION_SKIPPED |

These totals represent **simulated local customer credits**, not the actual recipient's internal accounting. Both proofs contain two distinct operations with a shared transaction hash, not a duplicate of one payment.

```sh
node check.js                            # all 12 reference fixtures
node check.js --adapter ./adapters/buggy.js  # expected exit 1
node check.js --json                     # exact ledger and reason codes
node --test                              # automated assertions
node scripts/serve.js                    # local browser demo at http://127.0.0.1:4173/
node scripts/build-web.js                # regenerate browser data / JSON reports
node scripts/verify-proofs.js            # optional live read-only proof verification
```

The bundled replay, fixtures and in-browser sample work offline at `web/index.html`. Use the local Node server for the staging check and live lookups. The import uses read-only Horizon GET requests. `npm run demo`, `npm test`, and `npm run dev` are aliases; no dependencies are required. Use Node.js 22+.

## Verified on-chain evidence

### Project-created Stellar testnet transaction

- Network: **Testnet**. Recipient and source accounts were funded with free Friendbot testnet XLM; the proof used no mainnet or real funds.
- Hash: `acddeff624bcca215984d2016b92eaeebb4d734d472fb3463a5222ad0ce63856`
- Ledger: **6504885**
- Source public key: `GBN5JRO5JNUY64WVRA4OCZ7PLRXB2JI27KUNVFHYWVAFFE3RQXCQ3A5Q`
- Destination public key: `GDSVQDAOXJY4WUEIJB6CY6WIVO2FGU7QSKCPHY32SOMRYOSMJL2W7S2R`
- Operation `27938268339269633`: **102.55 XLM**
- Operation `27938268339269634`: **0.93 XLM**
- Asset: native XLM; there is no asset issuer.
- [Horizon operations](https://horizon-testnet.stellar.org/transactions/acddeff624bcca215984d2016b92eaeebb4d734d472fb3463a5222ad0ce63856/operations)
- [Stellar Expert testnet](https://stellar.expert/explorer/testnet/tx/acddeff624bcca215984d2016b92eaeebb4d734d472fb3463a5222ad0ce63856)
- [Minimal verified proof record](evidence/testnet.json)

The transaction succeeded and exactly two payment operations were retrieved from Horizon on 29 December 2026. Testnet periodically resets; the included public-record snapshot preserves what was verified if the live testnet record becomes unavailable. Disposable signing material was held in process memory and discarded; no secret is included.

### Existing public-network example (read-only)

- Hash: `716696d9565e3d993f35c90078128022ec1a97d406faf97a1d911f07df597011`
- 17 December 2026; operation `283661119359664129` (102.55 USDC) and operation `283661119359664130` (0.93 USDC).
- Circle USDC issuer: `GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN`.
- [Horizon operations](https://horizon.stellar.org/transactions/716696d9565e3d993f35c90078128022ec1a97d406faf97a1d911f07df597011/operations) · [Stellar Expert public](https://stellar.expert/explorer/public/tx/716696d9565e3d993f35c90078128022ec1a97d406faf97a1d911f07df597011) · [Evidence snapshot](evidence/mainnet.json).

On-chain evidence confirms successful network payment operations, not any recipient's internal balance. The local replay preserves operation identity, asset/issuer and amounts but maps deposit routing to synthetic Customer A. No mainnet transaction was submitted.

## Coverage: 12 independent cases

| Group | Scenario | Default expectation |
|---|---|---|
| Identify | 4. Text memo | `0007` and `7` identify Customer A and Customer B separately |
| Identify | 5. Large numeric ID | `9007199254740993` and `9007199254740992` remain distinct strings |
| Identify | 6. Missing memo | Review, zero credits |
| Identify | 7. Unknown reference | Review, zero credits |
| Identify | 8. Muxed account | ID 42 routes 5 XLM to Customer B |
| Validate | 1. Standard XLM | Credit 1.0000001 XLM exactly |
| Validate | 2. Circle USDC | Credit 12.34 USDC with exact issuer |
| Validate | 3. Other USDC issuer | Reject, zero credits |
| Validate | 11. Strict-send / strict-receive | Received amount and asset: 8.72 USDC and 13.01 XLM |
| Validate | 12. Unsupported account merge | Reject, zero credits |
| Protect | 9. Two operations / one hash | Two credits totaling 103.48 USDC |
| Protect | 10. Repeated delivery | One 50 USDC credit, second delivery duplicate |

The reference passes all twelve; the negative control fails only case 9. Case 4 and 5 now deliver both similar references rather than just one. The testnet proof is a separate variant of case 9, not a thirteenth fixture. Amount arithmetic is integer ten-millionths via BigInt. Exact decimal strings and exact asset issuer matter, not the aggregate alone.

## Adapter interface: recorded entries, not claimed outcomes

Each case gets an isolated journal. A local adapter receives a disposable context with `pool`, `circle`, `customers`, `policy`, and a write-only-to-runner audit interface `ledger`. The runner marks each delivery boundary, awaits the handler, reads actual appended entries, then compares them with independent expectations. Returning an object that merely *claims* a credit is ignored and fails.

```js
module.exports = ({ ledger, pool, circle, customers, policy }) => {
  return async op => {
    // Call your real isolated test handler and await all writes.
    const actual = await localTestHandler.handleAndReadNewEntries(op);
    for (const entry of actual) {
      if (entry.status === 'credit') ledger.credit({
        operationId: entry.operationId,
        customer: entry.customer,
        asset: entry.asset,
        issuer: entry.issuer,
        amount: entry.amount
      });
      else ledger.decision({
        operationId: entry.operationId,
        status: entry.status,
        reason: entry.reason
      });
    }
  };
};
```

This sketch shows the local journal interface. To use it, implement `localTestHandler` with your own application and disposable storage. See executable [reference](adapters/reference.js) and [negative control](adapters/buggy.js). Use `node check.js --adapter ./my-adapter.js`. The journal performs no automatic deduplication so accidental duplicate credit writes are detectable. `ledger.hasCredit(operationId)` and `ledger.hasTransactionCredit(hash)` query actual recorded credits; the latter deliberately demonstrates the faulty deduplication rule. The runner controls the read checkpoint and rejects writes outside active delivery.

Valid decisions: `review`, `reject`, `duplicate`. Reason codes: `ISSUER_NOT_ALLOWED`, `NUMERIC_MEMO_POLICY`, `MISSING_REFERENCE`, `UNKNOWN_REFERENCE`, `UNSUPPORTED_OPERATION`, `OPERATION_ALREADY_CREDITED`, `TX_HASH_ALREADY_CREDITED`. Credits use `CREDIT_POSTED`. The verifier emits mismatch reasons such as `HASH_COLLISION_SKIPPED`, `MISSING_CREDIT`, `EXTRA_CREDIT`, `WRONG_CUSTOMER`, `WRONG_AMOUNT`, `WRONG_ASSET_OR_ISSUER`, `WRONG_OPERATION`, and `MISSING_JOURNAL_ENTRY`.

Policy defaults: `{"numeric":"credit","missing":"review","unknown":"review","issuer":"reject","unsupported":"reject"}`. Run with `--policy test/policy.json` to change configured decisions.

## Live transaction import via Horizon

Open the local browser demo via `node scripts/serve.js`. Paste a 64-character hex transaction hash, select Testnet or Public (read-only), and fetch. The server checks successful transaction status, two standard payment operations, distinct operation IDs, common destination and same asset. Native XLM and the configured public-network Circle USDC issuer are supported. All other shapes are rejected. Preview verified public fields, then replay with synthetic customer routing. The imported example is labeled separately and does not change the regression fixtures.

This is an off-chain **deposit-handler replay**, not an on-chain replay or signing service. No arbitrary Soroban invocation. No network access is needed for the bundled examples.

## Interface and reports

- `web/index.html`, `web/style.css`, `web/app.js`: responsive Manrope/cobalt light and dark UI, original logo graphics preserved.
- `web/report-data.js`: generated by the runner from journal evidence. The replay model refuses inconsistent passing reports.
- `web/replay-model.js`: one model drives verdict, credits, missing total and operation states.
- `evidence/reference-report.json` and `evidence/negative-report.json`: exact machine-readable reports.
- `artifacts/screenshots/` contains earlier v0.4.2 captures of hero, connect, evidence, coverage and local, plus the updated replay capture for this revision.
- `evidence/QA.md`: QA report and scope; adjacent text logs record test and CLI results.
- `web/xetlo-source.zip`: local source download with screenshots. The inner ZIP excludes itself. After extracting that download, run `python3 scripts/pack-source.py` to enable the download link again.

## Scope and limitations

Local MVP for incoming Stellar deposits. No hosted integration, production listener, key management, custody or real balance processing. Independent team integration is unproven. The reference uses an in-memory journal; it does not establish database transaction durability, concurrent redeliveries, crash recovery, production readiness, or authenticity of external audit data. You must bridge actual application postings rather than synthesize observations from input fixtures. Local adapter code is trusted and runs with the Node process's permissions; do not run unknown adapters or attach a production store. No real customer data or credentials are required. A passing regression suite does not prove that a production crediting pipeline is correct.

## Supplemental Soroban evidence

The separate [counter receipt](web/deposits.json) records demo units only. No tokens moved. Static sites query testnet RPC directly. Loopback uses the Node proxy. Both keep the saved snapshot labeled if live verification fails. Horizon import requires the local Node server. The following event explorer uses a different contract.

The browser reads Stellar testnet RPC at https://soroban-testnet.stellar.org using getLatestLedger and getEvents. The preset is the testnet native XLM Stellar Asset Contract `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC`. [Recorded RPC evidence](evidence/soroban-testnet.json) includes a transfer in ledger 6505420, transaction `7cff7912d03ef7f8b8f325f548b322f5297ccfd8287b886a93900dd447ebc571`, on 2026-12-29 at 13:26:01 UTC. The form queries live data. It never substitutes this snapshot.

The example filters for four-topic transfers. Editing the contract clears that filter. Load more uses the RPC cursor in pages of ten within the original 100-ledger window. Empty results are valid. Retention, network issues and testnet resets can affect availability. Values are in raw contract units. Unknown SCVals stay as base64 XDR and the raw event is inspectable. This preview performs no invocation, signing or full contract tests. An event alone cannot demonstrate a customer credit.

## License

Xetlo is open source under the [MIT License](LICENSE). Copyright (c) 2026 Elijah Isioma.

Manrope is distributed under the [SIL Open Font License](web/manrope-OFL.txt).
