Draft for Elijah’s review

Subject — Could we try an operation-level regression case with Wallet Backend?

Hi Stellar Wallet Backend maintainers,

I’d like your feedback on a local integration test for downstream consumers of Wallet Backend. It checks whether two Stellar operations under one transaction hash survive ingestion as separate customer credits.

Could we spend 30 minutes pairing on a disposable consumer that maps operation IDs into Xetlo’s test interface? I’d bring the synthetic payloads and expected postings. I’d particularly like to learn where you’d place the assertion in a consumer’s existing test suite.

You’d get a reproducible case and the request trace for review. No repository access or live accounts needed.

Elijah
