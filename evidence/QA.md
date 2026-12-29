# Local release candidate QA — 29 December 2026

No deployment, repository creation or submission. Existing attached implementation and current public site were inspected first. The pre-existing CLI baseline was 25/25 automated tests; it relied on adapter-returned results. The new runner evaluates the journal entries actually appended per delivery, and one replay model renders the verdict and operation states together.

## Automated checks

Node.js v24.24.0; no dependency installation for the release candidate.

| Requirement | Result |
| --- | --- |
| P0a — hash-only adapter | PASS (test detects negative control); second operation skipped, 102.55 recorded vs 103.48 expected; HASH_COLLISION_SKIPPED, MISSING_CREDIT, ENTRY_MISMATCH |
| P0b — operation-ID adapter | PASS; both distinct operation IDs credited, 103.48 total |
| P0c — repeat delivery | PASS; one 50 USDC credit; repeat has OPERATION_ALREADY_CREDITED; no additional entry |
| P0d — regression | PASS; 12/12 reference fixtures; 11/12 deliberate hash-only negative control |
| P1 — proof records | PASS; live Horizon read-only verification of both evidence snapshots |
| P2 — journal audit | PASS; fabricated adapter return cannot pass without a recorded credit; wrong/missing/extra entries detected |
| P3 — constrained import | PASS; live testnet import and replay in local browser; invalid, mismatched and unsupported inputs rejected in automated tests |

Commands:
- `node --test`: 39 tests, 39 pass, 0 fail, 0 skipped.
- `node check.js`: 12/12, exit 0.
- `node check.js --adapter ./adapters/buggy.js`: 11/12, expected exit 1.
- `node check.js --demo`: both proof variants detect the deliberate failure; DEMO PASS, exit 0.
- `node check.js --json`: valid exact journal/decision JSON (automated CLI test).
- `node scripts/verify-proofs.js`: both public evidence snapshots match live Horizon inputs, exit 0.
- `node scripts/build-web.js`: generated JSON and JS compared to freshly computed journal reports (automated freshness check).

See the accompanying text logs and JSON reports. The public payment data is real; the customer credits are simulated.

## Browser checks (local server only)

Chrome desktop CSS viewport 1363px (1348px document client width); mobile same-origin iframe CSS viewport 390 × 844px (375px client width with desktop browser scrollbars). Both had document scrollWidth equal to clientWidth. Mobile full-page captures expand the test frame to 390 × 6515px; at that size scrollWidth equals clientWidth (390px).

- PASS: headline and original logo visible; light and dark themes; no observed layout overlap/horizontal overflow.
- PASS: replay hash mode shows 102.55, Failed, second payment Skipped; operation-ID mode shows 103.48, Passed, both Credited. Desktop and narrow viewport exercised.
- PASS: loader preview opens; white X silhouette, glancing eyes, no gradient tile.
- PASS: coverage inspector changes expected/actual details and negative-control reason codes.
- PASS: local real testnet import, preview, replay and both modes.
- PASS: local source ZIP download link reachable, browser download completed.
- CSS and scroll logic honor prefers-reduced-motion. Native-device and major-engine cross-browser tests were not performed.

Screenshots are exact browser captures from the local review candidate, one of each theme at each width. Mobile dark shows the keyboard focus ring from the theme switch.

## Limits

The reference journal is in memory, sequential, and uses a synthetic customer mapping. It does not prove production durability, concurrent delivery, crash recovery, or independent app integration. The optional import accepts exactly two ordinary same-asset payments to a common destination, and needs Horizon connectivity. Testnet can reset. No private keys or real customer data are bundled.
