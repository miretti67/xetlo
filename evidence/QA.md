# Xetlo v0.4.2 verification record

## Application

The current revision passes 95 automated tests with zero skips or failures. See [test output](test-run.txt). The previous release verified 94 automated tests and the additional regression checks reproducibility of the built-in Connect sample. All 12 reference fixtures passed. The hash-only adapter failed case 9 and passed 11, as expected. The offline demo detected both negative controls. The Connect retry sequence is a separate HTTP check.

## Browser and independent implementation

[Browser results](../proof/regression.log) include the local Chromium suite, a static-origin simulation and read-only network checks. The static test intercepts asset paths at review.invalid and serves local web files. With --live it calls Stellar directly, then tests controlled RPC responses. No public deployment was changed by those checks. The current [accessibility and touch regression results](../proof/accessibility-browser.json) cover local browser emulation at 360, 390, 430 and 1440 CSS pixels, both themes, explicit resets, repeatable sample outcomes, motion preference recovery and media/data failure fallbacks. These checks were not performed on a physical phone.

[SQLite results](../proof/browser.log) cover separate processes on ports 4311 and 4312. Both receive three POSTs and a GET per run. The positive case preserves exactly two credits. The fault case has two amount mismatches. The independent receiver uses volatile memory. No third-party adoption, durability, concurrent delivery or production behavior was tested.

## Scope

No token transfers or new contract deployment. The saved deployment, SDK outputs, Wasm and counter events are historical artifacts. The application checks event identity and running balances. This review did not compile Rust or re-run the Python SDK deployment workflow. Testnet history and external links can expire.
