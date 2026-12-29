# Xetlo v0.4.0 local review

29 December 2026. Source base is miretti67/xetlo at 9950c5024d24bd758f0eaa0abb70d87e0faa62da. The original web assets were compared with the live v0.2.0 files before the v0.3.0 checkpoint. The v0.4.0 workspace is a separate copy. No publishing, pushes or submissions.

## Automated verification

- Node.js v24.22.3. Run `npm run build`, `npm test`, `node check.js` and `node check.js --demo`.
- 83 Node tests passed. Reference fixtures 12/12. Hash-only negative control 11/12. The expected failure is case 9, where the second payment is skipped.
- The suite covers the journal, operation and asset checks, the Connect protocol, malformed responses, timeouts at each step, run isolation, the sample server over loopback, Horizon errors, Soroban event parsing and cursor behavior.
- Both stored payment proofs matched Horizon. Both networks’ Horizon and Stellar Expert URLs returned HTTP 200.
- Browser regression command used with the local site and sample on alternate loopback ports: `python3 scripts/browser-check.py --port 4174 --sample-port 3001 --live`. Chromium used the workspace proxy CA in an isolated test profile. The local server used Node's system CA and environment proxy options. TLS verification remained enabled.

## Manual and browser review

- Verified replay toggling, the 103.48 XLM reference result, the 0.93 XLM shortfall, both evidence selections and 24 fixture selections.
- Verified sample PASS and FAIL, live localhost PASS, the payload inspector, consent reset, invalid URL, HTTP and network messages, three clipboard actions and the ZIP download.
- The testnet transaction imported successfully. The same hash was absent on the public network. Changing network invalidated the pending preview.
- Stellar RPC returned ten native XLM transfers, then ten more using a cursor. One observed window was 6507012–6507111. Its first transfer had transaction hash `761ffa31509d64e09c43c69ad0fc34f0b9ebf622bba093b796aa8767fab6722d`. The separate archived [RPC response](soroban-testnet.json) records a transfer at ledger 6505420. Results change as testnet advances.
- Checked keyboard navigation and horizontal overflow at 14 widths from 320 to 1440 pixels. Reviewed 20 section captures at 1440 and 390 pixels wide. Capture heights expand to show each section. The light captures show the faulty path and the dark captures show the correct path. Automated axe checks in those four configurations reported no WCAG A/AA violations in the rules tested. These checks do not certify accessibility.

## Limits

No independent staging app was supplied. The Node handler demonstrates an actual HTTP round trip using disposable in-memory records. A service can misreport credits. PASS only describes the two reported test operations. This does not establish production reliability, crash recovery or concurrent delivery safety. Soroban is a read-only event preview. Xetlo does not sign or submit transactions or hold funds.
