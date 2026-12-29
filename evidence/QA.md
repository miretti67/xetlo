# Xetlo v0.4.2 verification record

## Application

Node v24.22.3 ran the build and 94 tests with zero skips or failures. See [test output](test-run.txt). All 12 reference fixtures passed. The hash-only adapter failed case 9 and passed 11, as expected. The offline demo detected both negative controls. The Connect retry sequence is a separate HTTP check.

## Browser and independent implementation

[Browser results](../proof/regression.log) include the local Chromium suite, a static-origin simulation and read-only network checks. The static test intercepts asset paths at review.invalid and serves local web files. With --live it calls Stellar directly, then tests controlled RPC responses. No public deployment was changed. In this workspace Chromium needed an isolated profile with the system proxy CA trusted. Node used --use-env-proxy --use-system-ca.

[SQLite results](../proof/browser.log) cover separate processes on ports 4311 and 4312. Both receive three POSTs and a GET per run. The positive case preserves exactly two credits. The fault case has two amount mismatches. The independent receiver uses volatile memory. No third-party adoption, durability, concurrent delivery or production behavior was tested.

## Scope

No token transfers or new contract deployment. The saved deployment, SDK outputs, Wasm and counter events are historical artifacts. The application checks event identity and running balances. This review did not compile Rust or re-run the Python SDK deployment workflow. Testnet history and external links can expire.
