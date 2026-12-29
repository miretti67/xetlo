# Xetlo

**One Stellar transaction. Two deposits. Did your app credit both?**

Test the right customer, the right amount and exactly-once delivery with a local, non-custodial deposit-credit test harness. The same Stellar transaction hash may identify more than one payment operation. Treating a transaction hash as a unique deposit can silently skip legitimate credits.

**Live demo:** https://xetlo.elijah-isiom-7304.chatgpt.site/  
**Repository:** https://github.com/miretti67/xetlo

![Xetlo v0.2.0 desktop](screenshots/Xetlo-v0.2.0-desktop-light.jpg)

## Try it now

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

The website can also be opened offline directly at `web/index.html`. Import requires the local Node server and a network connection. It uses only read-only Horizon GET requests. `npm run demo`, `npm test`, and `npm run dev` are aliases; no dependencies are required. Use Node.js 22+.

## Verified on-chain evidence

### Featured: project-created Stellar testnet transaction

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

The reference passes all twelve; the negative control fails only case 9. Case 4 and 5 now deliver both similar references rather than just one. The featured testnet proof is a separate variant of case 9, not a thirteenth fixture. Amount arithmetic is integer ten-millionths via BigInt. Exact decimal strings and exact asset issuer matter, not the aggregate alone.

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

This is a **contract sketch**, not an existing integration; implement `localTestHandler` with your own application and disposable storage. See executable [reference](adapters/reference.js) and [negative control](adapters/buggy.js). Use `node check.js --adapter ./my-adapter.js`. The journal performs no automatic deduplication so accidental duplicate credit writes are detectable. `ledger.hasCredit(operationId)` and `ledger.hasTransactionCredit(hash)` query actual recorded credits; the latter deliberately demonstrates the faulty deduplication rule. The runner controls the read checkpoint and rejects writes outside active delivery.

Valid decisions: `review`, `reject`, `duplicate`. Reason codes: `ISSUER_NOT_ALLOWED`, `NUMERIC_MEMO_POLICY`, `MISSING_REFERENCE`, `UNKNOWN_REFERENCE`, `UNSUPPORTED_OPERATION`, `OPERATION_ALREADY_CREDITED`, `TX_HASH_ALREADY_CREDITED`. Credits use `CREDIT_POSTED`. The verifier emits mismatch reasons such as `HASH_COLLISION_SKIPPED`, `MISSING_CREDIT`, `EXTRA_CREDIT`, `WRONG_CUSTOMER`, `WRONG_AMOUNT`, `WRONG_ASSET_OR_ISSUER`, `WRONG_OPERATION`, and `MISSING_JOURNAL_ENTRY`.

Policy defaults: `{"numeric":"credit","missing":"review","unknown":"review","issuer":"reject","unsupported":"reject"}`. Run with `--policy test/policy.json` to change configured decisions.

## Small import slice

Open the local browser demo via `node scripts/serve.js`. Paste a 64-character hex transaction hash, select Testnet or Public (read-only), and fetch. The server checks successful transaction status, two standard payment operations, distinct operation IDs, common destination and same asset. Native XLM and the configured public-network Circle USDC issuer are supported. All other shapes are rejected. Preview verified public fields, then replay with synthetic customer routing. The imported example is labeled separately and does not change the regression fixtures.

This is an off-chain **deposit-handler replay**, not an on-chain replay or signing service. No arbitrary Soroban invocation. No P3 network access is needed for the bundled examples.

## Interface and reports

- `web/index.html`, `web/style.css`, `web/app.js`: responsive Manrope/cobalt light and dark UI, original logo graphics preserved.
- `web/report-data.js`: generated by the runner from journal evidence. The replay model refuses inconsistent passing reports.
- `web/replay-model.js`: one model drives verdict, credits, missing total and operation states.
- `evidence/reference-report.json` and `evidence/negative-report.json`: exact machine-readable reports.
- `screenshots/`: four full-page local review captures (desktop light/dark, 390px light/dark).
- `evidence/QA.md`: QA report and scope; adjacent text logs record test and CLI results.
- `BUIDL.md`: drafted submission copy, not submitted.
- `web/xetlo-source.zip`: source-only download for the local judge-facing webpage, excluding itself and full screenshots to avoid recursive archives. If you extract this smaller source-only download and want its own local download link, regenerate it with `python3 scripts/pack-source.py`; the CLI and replay work without it.

## Honest scope

Local MVP for incoming Stellar deposits. No hosted integration, production listener, key management, custody or real balance processing. Independent team integration is unproven. The reference uses an in-memory journal; it does not establish database transaction durability, concurrent redeliveries, crash recovery, production readiness, or authenticity of external audit data. You must bridge actual application postings rather than synthesize observations from input fixtures. Local adapter code is trusted and runs with the Node process's permissions; do not run unknown adapters or attach a production store. No real customer data or credentials are required. A passing regression suite does not prove that a production crediting pipeline is correct.

## License and release status

Original project source is provided for owner review; license is intentionally not assigned yet. Manrope is distributed under the included [SIL Open Font License](web/manrope-OFL.txt). The logo assets are preserved from the existing design. Live demo and public repository are linked at the top of this README.
