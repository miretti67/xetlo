# Xetlo v0.4.2, verification notes

**Will your app credit both payments and ignore a retry?** Xetlo tests the code that credits a customer before it ships.

## Demo and verification in 60 seconds

[Live demo: Vercel (primary)](https://xetlo.vercel.app/) · [Previous demo walkthrough](https://github.com/miretti67/xetlo/releases/download/v0.4.2/xetlo-judge-demo.mp4) · [Repository](https://github.com/miretti67/xetlo) · [Testnet transaction](https://stellar.expert/explorer/testnet/tx/acddeff624bcca215984d2016b92eaeebb4d734d472fb3463a5222ad0ce63856)

The Vercel link above is the current interactive demo. To run it locally instead, use the supplied build. With Node.js 22+ run `node scripts/serve.js` and open http://127.0.0.1:4173/.

1. **0–15 seconds**: Replay the [recorded Public USDC payments](evidence/mainnet.json). A hash-only rule skips 0.93 USDC. Choose Operation ID to record 103.48 USDC instead of 102.55. Reset replay restores the default. Choose Testnet XLM separately for the project-created testnet proof. Customer credits are simulated.
2. **15–40 seconds**: Open Browser staging test. Choose Correct, Faulty and Blind, then click Run sample test. Inspect three synthetic deliveries (1, 2, 1) and one credits lookup. The expected two rows stay fixed.
3. **40–60 seconds**: Compare the independent [SQLite pass](proof/PASS.png) and [amount failure](proof/FAIL.png). Run `node check.js --demo` for the offline comparison and `node --test` for the suite.

## What makes the check useful

One Stellar transaction can contain distinct payment operations. A shared hash loses a legitimate payment. An append-only receiver pays twice on redelivery. Xetlo compares reported rows by operation ID, amount, customer, asset and hash. Samples use a fixed synthetic fixture; staged HTTP runs retain fresh identifiers. Matching the total alone cannot pass.

| Handler | Reported credits | Verdict |
| --- | --- | --- |
| Correct | 102.55 and 0.93 XLM | PASS |
| Faulty, hash only | 102.55 XLM | FAIL · missing operation 2 |
| Blind, every delivery | 102.55, 0.93 and 102.55 XLM | FAIL · duplicate operation 1 |

## Independent local reproduction

Run `python proof/independent.py` and `python proof/independent.py --fault` in separate terminals alongside the local site. In Connect confirm disposable staging and check http://127.0.0.1:4311 then http://127.0.0.1:4312. The [Python receiver](proof/independent.py) uses in-memory SQLite with a unique (run_id, operation_id) pair. It imports no Xetlo handler code. Both runs return two rows. Fault mode stores 0.01 XLM twice, proving that row count alone is insufficient.

[95 automated tests](proof/tests.log) · [12 reference fixtures](proof/build.log) · [HTTP results](proof/browser.log) · [MIT license](LICENSE)

Connect checks one sequential synthetic retry and trusts reported entries. External adoption, concurrent delivery, restart durability and production accounting remain unverified.

## Supplemental Soroban evidence

[Saved counter events](web/deposits.json) and [contract receipts](REVIEW.md#supplemental-testnet-counters) show 125 then 75 demo units, reaching 200. No tokens moved. The read-only viewer checks this example against testnet history when available. It cannot verify customer credits or general contract correctness.
