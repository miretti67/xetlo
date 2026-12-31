# Xetlo v0.4.2 · Local review

Start with [the quick demo and setup guide](README.md#try-xetlo-in-60-seconds). Run each service in a separate terminal from this directory.

    node scripts/serve.js
    python proof/independent.py
    python proof/independent.py --fault

Use Python 3.11+ and Node 22+. On managed networks Node 24.22+ can use `node --use-env-proxy --use-system-ca scripts/serve.js`.

## Independent HTTP proof

The Python standard-library receiver implements the README HTTP spec with SQLite in memory and a unique (run_id, operation_id) key. No Xetlo handler code is imported. The test is a local implementation exercise, with no outside team or production ledger involved.

At http://127.0.0.1:4173/#connect enter each URL, confirm disposable staging and click Run staging test. Use 127.0.0.1 exactly for CORS.

* http://127.0.0.1:4311 passed. One native credit per operation, 102.55 and 0.93 XLM for customer-42.
* http://127.0.0.1:4312 failed as intended. Operation 1 and operation 2 both had the wrong amount. Fault mode stores 0.01 XLM each. Synthetic amounts only.

See proof/PASS.png, FAIL.png, pass.log, fail.log and browser.log. Each log shows the first delivery repeated after the second, followed by one GET. To recapture, install Playwright for Python with system chromium on PATH and leave the services running.

    python -m pip install playwright
    python proof/browser.py

## Regression results

95/95 Node tests passed. The reference passes 12/12. The hash-only negative control fails case 9 as expected. See proof/tests.log, proof/build.log and proof/regression.log. Run npm run build, npm test and npm run demo. The disposable browser checks are described in README.md. The local accessibility suite covers reset behavior, touch targets, themes, sample reproducibility, motion preference changes and missing-media or missing-report fallback. See proof/accessibility-browser.json and scripts/accessibility-check.py. Run python scripts/judge-check.py for the static-origin simulation. Its optional --live mode also expects a local Node server on port 4174 and testnet access.

## Supplemental testnet counters

RPC https://soroban-testnet.stellar.org returned SUCCESS for both deposits. The contract uses persistent storage keyed by customer address. It requires customer authorization, accepts positive i128 amounts and emits (deposit, customer) with (amount, resulting balance). These are demonstration counters. No tokens move. Only Friendbot supplied network fees.

[Contract CD5L6N2NLB5RR3AEXX4R3TKP6YUS4QRKCOOLKRIZ4KRSF3EIQIJCVRPO](https://stellar.expert/explorer/testnet/contract/CD5L6N2NLB5RR3AEXX4R3TKP6YUS4QRKCOOLKRIZ4KRSF3EIQIJCVRPO)

Customer GBYXME3QO3LEMFPRWRGPH7RELXA62YUFB3AO4ZBJ6DSRJM6TJYJYGWVJ

| Ledger | Amount | Balance | Transaction |
|---|---:|---:|---|
|6507256|125|125|[aaf3704d1c99574dfce48236988d876a1dc55eddf5b7a918372788d3ad3d4ec0](https://stellar.expert/explorer/testnet/tx/aaf3704d1c99574dfce48236988d876a1dc55eddf5b7a918372788d3ad3d4ec0)|
|6507257|75|200|[b14458d46a0e8220eea507ef5005938a7df93f003261fab288a83a6fb6d885b7](https://stellar.expert/explorer/testnet/tx/b14458d46a0e8220eea507ef5005938a7df93f003261fab288a83a6fb6d885b7)|

Open #deposits. Public static pages query Stellar directly. On loopback the Node server queries the same fixed contract and ledger interval [6507256,6507258). Both verify two matching event identities, topics, values and balances. History may expire. A saved snapshot never counts as a fresh verification. See web/deposits.json and proof/deposit1.json and proof/deposit2.json. The contract receipt predates this release. No redeployment is needed.

For an independent read-only check, run in a virtual environment

    python -m pip install stellar-sdk==17.1.0
    python proof/verify.py

This also simulated balance(customer) and read 200 at ledger 6507274. To create a NEW testnet run in a separate copy, with Rust 1.101 and XETLO_TEST_SECRET unset, use the following commands. This overwrites the copy’s RPC records and generates different identifiers. The original report and screenshots refer only to the original run.

    rustup target add wasm32v1-none
    cargo build --locked --manifest-path contract/Cargo.toml --target wasm32v1-none --release
    python contract/run.py

