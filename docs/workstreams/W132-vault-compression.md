# W132 — Compress Vault payloads before encryption

Date: 2026-11-29
Status: implemented and verified on the website and the relay

## Why

The Vault encrypts premium text, keyrings and at-rest bundles with AES-256-GCM.
Ciphertext is incompressible, so HTTP/CDN Brotli could not reclaim any of it:
30,000 bytes of text became ~40,000 base64url characters, and anything larger
needed extra companion comments, broadcasts and read requests.

## Shipped

### Content payloads

- `vaultCrypto.encryptPayload(..., { compress: true })` gzips the plaintext
  before AES-GCM and adds `comp: "gzip"` plus `cbytes` only when the result is
  strictly smaller.
- `bytes` and `hash` still describe the **uncompressed** text. Edit detection,
  post-level integrity checks and the multi-part contract are unchanged.
- `decryptPayload` rejects unknown `comp` values, checks `cbytes` before
  decompressing, bounds decompression at 1 MiB, and checks `bytes` after UTF-8
  decoding.
- `chunkVaultPayload` compresses each part, starts at 80,000 plaintext bytes and
  halves a part until its ciphertext is at most 60,000 characters. A post is
  capped at 500,000 plaintext bytes and 32 parts. Chunk encryption and
  decryption now run in parallel.
- The composer measures the compressed size with a debounced pass and shows the
  real transport. Highly compressible posts that used to need companion
  comments can stay inline.

### Keyrings and envelopes

- `sealKeyring` / `openKeyring` support `comp: "gzip"` on the sealed blob.
- Creator vaults, reader recovery files and relay bundles use one shared
  passphrase envelope (`vaultEnvelope.js`) with optional gzip and a bounded
  decompressor.
- The vault at-rest save path reuses the stored KDF salt and caches the derived
  non-extractable key for five minutes, removing a 310k-iteration PBKDF2 pass
  from repeated saves. `lockCreatorVault()` clears the cache.

### Shared helper

`src/services/compression.js` is now the single gzip implementation for Vault,
blog CSS and theme share codes. It cancels a decompression stream as soon as a
payload crosses the configured limit.

### Relay parity

`banksia-vault-relay` adds the same `comp: "gzip"` handling to content helpers,
keyring sealing, the relay bundle and the sharded bulletin keyring, using
Node's `zlib` with the same 1 MiB decompression bound. The managed upload portal
(`deploy/relay-portal/lib.mjs`) also accepts compressed bundles before it writes
a tenant, and an interop test covers a website-written bundle.

## Limits

| Limit | Value |
| --- | --- |
| Inline ciphertext | 40,000 base64url chars |
| Post plaintext | 500,000 bytes |
| Companion part ciphertext | 60,000 base64url chars |
| Companion part plaintext start | 80,000 bytes |
| Companion parts | 32 |
| Decompressed payload | 1 MiB per part / assembled |

## Compatibility

`comp` is additive and keeps `v: 1` / `alg: "A256GCM"`. A reader that does not
know the field decrypts compressed bytes and then fails the UTF-8 or hash check;
it cannot render partial plaintext. Deploy readers before publishing compressed
content.

## Verification

- `bun run test:unit` — 2,599 tests pass.
- `bun run lint` — clean.
- `bun run build` — succeeds.
- Relay: `npm run typecheck` and `npm test` — 59 tests pass.
