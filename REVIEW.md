# Xetlo v0.4.1 · Elijah’s private review · 29 December 2026

## Testnet evidence

RPC https://soroban-testnet.stellar.org returned SUCCESS for both deposits. The contract uses persistent storage keyed by customer address. It requires customer authorization, accepts positive i128 amounts and emits (deposit, customer) with (amount, resulting balance). These are demonstration counters. No tokens move. Only Friendbot supplied network fees.

[Contract CD5L6N2NLB5RR3AEXX4R3TKP6YUS4QRKCOOLKRIZ4KRSF3EIQIJCVRPO](https://stellar.expert/explorer/testnet/contract/CD5L6N2NLB5RR3AEXX4R3TKP6YUS4QRKCOOLKRIZ4KRSF3EIQIJCVRPO)

Customer GBYXME3QO3LEMFPRWRGPH7RELXA62YUFB3AO4ZBJ6DSRJM6TJYJYGWVJ

| Ledger | Amount | Balance | Transaction |
|---|---:|---:|---|
|6507256|125|125|[aaf3704d1c99574dfce48236988d876a1dc55eddf5b7a918372788d3ad3d4ec0](https://stellar.expert/explorer/testnet/tx/aaf3704d1c99574dfce48236988d876a1dc55eddf5b7a918372788d3ad3d4ec0)|
|6507257|75|200|[b14458d46a0e8220eea507ef5005938a7df93f003261fab288a83a6fb6d885b7](https://stellar.expert/explorer/testnet/tx/b14458d46a0e8220eea507ef5005938a7df93f003261fab288a83a6fb6d885b7)|

Use Node 24.22+ and Python 3.11+ from the extracted xetlo directory. Start each service in a separate terminal.

    node --use-env-proxy --use-system-ca scripts/serve.js
    python proof/independent.py
    python proof/independent.py --fault

Visit http://127.0.0.1:4173/#deposits and click Verify both via RPC. Direct browser RPC was unreachable here, so the Node server sends getEvents with the fixed contract filter and ledger interval [6507256,6507258). The browser checks the returned IDs, topics, amounts and running balances against the saved record. RPC history expires and testnet resets can remove state. The labeled snapshot remains available in web/deposits.json. The proof directory contains the deployment log, SDK getTransaction responses (upload, create, deposit1 and deposit2), deposits.png and verify.log. Explorer links are conveniences. RPC supplied the evidence.

For an independent read-only check, run in a virtual environment

    python -m pip install stellar-sdk==17.1.0
    python proof/verify.py

This also simulated balance(customer) and read 200 at ledger 6507274. To create a NEW testnet run in a separate copy, with Rust 1.101 and XETLO_TEST_SECRET unset, use the following commands. This overwrites the copy’s RPC records and generates different identifiers. The original report and screenshots refer only to the original run.

    rustup target add wasm32v1-none
    cargo build --locked --manifest-path contract/Cargo.toml --target wasm32v1-none --release
    python contract/run.py

## Independent HTTP proof

The Python standard-library receiver implements the README HTTP spec with SQLite in memory and a unique (run_id, operation_id) key. No Xetlo handler code is imported. The test is a local implementation exercise, with no outside team or production ledger involved.

At http://127.0.0.1:4173/#connect enter each URL, confirm disposable staging and click Check staging endpoint. Use 127.0.0.1 exactly for CORS.

* http://127.0.0.1:4311 passed. One native credit per operation, 102.55 and 0.93 XLM for customer-42.
* http://127.0.0.1:4312 failed as intended. Operation 1 and operation 2 both had the wrong amount. Fault mode stores 0.01 XLM each. Synthetic amounts only.

See proof/PASS.png, FAIL.png, pass.log, fail.log and browser.log. Logs include repeated runs with fresh IDs. To recapture, install Playwright for Python with system chromium on PATH and leave the services running.

    python -m pip install playwright
    python proof/browser.py

## Regression results

    npm run build
    npm test
    npm run demo
    python scripts/pack-source.py
    node sample-handler.cjs

With the separate original sample on port 3000 and Xetlo on 4173, run in another terminal

    python scripts/browser-check.py

86/86 Node tests passed. Build verified 12/12 reference fixtures and caught the expected hash-only failure. Demo passed. Browser regression passed including layout at 14 widths. See proof/build.log, tests.log, demo.log and regression.log. The first regression attempts caught a disallowed heading and stale embedded ZIP. Both were corrected. Original mainnet fixtures were used only offline. Online mixed-network scripts and the browser suite’s --live mode were excluded to honor testnet-only scope. Older artifacts and BUIDL.md are historical v0.4.0 material.

Four unsent pilot drafts are in drafts/ in the private review package only. No publishing, push, production deployment or outreach.
