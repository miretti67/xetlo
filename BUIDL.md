# Xetlo v0.4.0 · Review draft

## Tagline

One Stellar transaction. Two payments. Did your app credit both?

## Short description

Xetlo is the payment-integrity testing layer between Stellar payments and customer balances. It tests whether a deposit handler credits the right customer, the right amount, exactly once. Stellar confirms payment operations; Xetlo checks what the application actually records in a disposable local ledger.

## Problem

A transaction can contain multiple successful payment operations. If a crediting handler deduplicates by transaction hash alone, it may credit the first payment and silently skip the second. Successful on-chain settlement does not guarantee correct off-chain customer accounting.

## Solution and demo

Xetlo compares independent expected actions against recorded local journal entries. The featured testnet transaction has two payments, 102.55 and 0.93 XLM. Replaying the operation IDs records 103.48 XLM; deliberately deduplicating by transaction hash records only 102.55 XLM and produces a detectable 0.93 XLM gap. The public Circle USDC comparison preserves the same amounts. These customer credits are simulated, not a claim about any recipient's real balance.

Twelve fixtures cover customer identification, exact asset/issuer validation, precision, unsupported operation handling, multi-operation transactions and repeat delivery. The reference passes 12/12; the deliberately faulty adapter passes 11/12 and fails the hash-collision case. Engineers can inspect expected versus actual actions and reason codes, or run the test harness locally.

## Evidence and try it

- [Project-created Stellar testnet operations](https://horizon-testnet.stellar.org/transactions/acddeff624bcca215984d2016b92eaeebb4d734d472fb3463a5222ad0ce63856/operations)
- [Stellar Expert testnet transaction](https://stellar.expert/explorer/testnet/tx/acddeff624bcca215984d2016b92eaeebb4d734d472fb3463a5222ad0ce63856)
- [Existing public USDC operations (read-only)](https://horizon.stellar.org/transactions/716696d9565e3d993f35c90078128022ec1a97d406faf97a1d911f07df597011/operations)

Extract the source with Node.js 22+ and run `node check.js --demo`. Run `node check.js` for all twelve scenarios and `node --test` for automated tests. No dependencies or credentials are needed. Launch `node scripts/serve.js` for an interactive local browser demo; the optional import uses read-only Horizon operation fetching.

## Scope and next steps

The testnet evidence comes from real operations. The Horizon import and Soroban event preview read live records. The preview does not invoke or test contracts. The browser and localhost handlers demonstrate the proposed HTTP adapter interface using synthetic credits. Teams can implement this protocol on disposable staging or use a local journal adapter. Independent staging integration remains unverified. It is not a hosted service or a production guarantee. Next: validate the adapter contract with independent engineering teams, persistent stores, concurrent delivery, and crash recovery.

**Submission status:** draft only. Repository URL, public demo URL, and screenshots require owner review before submission.
