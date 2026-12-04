# Tiny local models for Banksia

Research date: 2026-12-04
Status: research and brainstorm, not an implementation plan.

## First pass shipped

The first implementation slice is live in the composer:

- **Local dictation** — Silero VAD plus Moonshine Base, with a ~66.9 MB
  downloaded q8 model and a ~2.2 MB VAD asset bundled with the app. Audio is
  transcribed in a worker and never uploaded.
- **Harper grammar check** — a ~20 MB WebAssembly model served from
  `banksia.io` and loaded only after the writer enables it.

Both are opt-in and lazy. See [`docs/LOCAL_MODELS.md`](../LOCAL_MODELS.md) for
the implementation, pins and testing notes.

This note looks at what else could run on-device beside the existing TTS
engines. The filter is deliberately strict: models must be small enough for a
browser tab, permissively licensed enough for a public-domain app, and useful
to a specific Banksia surface. No cloud inference, no hidden upload, no
automatic download.

The existing TTS work is the template, not just the precedent. It already
proves the pattern this note recommends generalising:

- metadata-only registry, with provider code loaded lazily;
- pinned Hugging Face revisions, byte counts and SHA-256 hashes;
- explicit download dialog with progress and cancel;
- Cache API storage, `saveData` guard and a Remove action;
- single-threaded WASM by default, WebGPU optional;
- "runs locally; text never leaves this device" copy that is actually true;
- real-browser smoke tests, not only mocked providers.

See [`docs/TTS.md`](../TTS.md) and `src/services/tts/` for the current shape.

---

## 1. Why this is a good fit for Banksia

Banksia is unusually well positioned for a small on-device model layer:

- It is already local-first. Drafts, layouts, moderation policy, appearance and
  saved searches live in the browser.
- It already ships `@huggingface/transformers` 4.3.2 and `onnxruntime-web`.
- It already has a CSP that allows `wasm-unsafe-eval` and module workers.
- It has real surfaces where tiny models help: composer, post reader, search,
  image uploads, moderation, blog/skin assets, Lightning QR codes and the
  16-locale interface.
- It has an explicit design rule that moderation must be explainable and
  overrideable. Local models fit that rule better than a remote classifier
  because the user can see the signal and keep the data.
- It has an accessibility principle. Local alt-text and dictation are direct
  wins, not novelty features.

The same principles also rule things out: no auto-summarised chain news, no
sentiment scores presented as truth, no price prediction, no voice cloning, and
no model that silently hides a post.

---

## 2. Constraints that decide what is viable

| Constraint | Consequence |
| --- | --- |
| Single-threaded WASM by default; no COOP/COEP | Prefer models under ~250 MB and prefer encoder-only or short-context decoders. Do not require `SharedArrayBuffer`. |
| WebGPU is optional, not guaranteed | Every feature needs a WASM fallback or a clear "needs WebGPU" state. |
| Mobile Safari and low-memory devices | Gate large models on `navigator.deviceMemory`; unload after idle; never preload on page load. |
| PWA offline shell | Model weights must stay out of the app-shell precache. Use a separate Cache API namespace per family. |
| Cache eviction | Re-verify a model before use; show storage used; offer Remove and Clear all. |
| Public-domain project (Unlicense) | Prefer Apache-2.0, MIT and CC-BY-4.0. Treat CC-BY-SA, CC-BY-NC, Gemma Terms, LFM Open License and OpenRAIL-M as legal-review items. |
| Trust and explainability | Model output is a suggestion or advisory, never an authority. Label generated text and never auto-publish. |
| Privacy | Text, audio and images stay in the tab. Only model file paths touch the network. |

Sizes below are approximate browser downloads measured from current ONNX
exports (the `localmodel.run` browser catalogue, updated 2026-11-30, and model
cards). They are not promises: pin the revision, measure the actual files, and
record hashes exactly as the TTS manifests do.

---

## 3. Candidate map by surface

| Surface | Candidate | Why it helps |
| --- | --- | --- |
| `/compose` | Dictation (Moonshine Base + Silero VAD) | Write a post or comment by voice without sending audio anywhere. |
| `/compose` | Grammar/style (Harper WASM) | Local proofreading that keeps up with typing. |
| `/compose` | Tag and entity suggestions (YAKE + embeddings, or GLiNER) | Suggest Hive tags/communities from the draft, with a reason. |
| `/compose` | Secret/PII guard (deterministic, optional small model) | Stop a user pasting a WIF key or seed phrase into a public post. |
| `/compose`, media library | Auto alt-text (SmolVLM-256M or Florence-2-base) | Accessibility and better blog/social previews; draft text, user edits. |
| `/compose`, media library | Background removal (MODNet) | Clean logos, avatars, hero images for blogs and skins. |
| `/compose`, uploads | Image safety (NSFW classifier) | Local, advisory sensitivity signal before publish. |
| Post reader | Language detection (fastText LID) | Correct `lang` attributes, TTS voice choice, translation routing. |
| Post reader | Translation (OPUS-MT per pair) | Read a post in your language without a translation service. |
| Post reader | Related posts / local index (MiniLM or EmbeddingGemma) | Offline "more like this", no HiveSense round trip for cached posts. |
| `/search` | Local semantic index + optional reranker | Search drafts, saved posts and cached content by meaning, offline. |
| `/settings/moderation` | NSFW image signal, near-duplicate text, toxicity (optional) | More local signals for the existing explainable policy. |
| `/settings/blog`, Skin Studio | Background removal, alt text, palette extraction | Creator asset cleanup without uploading originals. |
| `/lightning` | QR decode (zxing-wasm) | Read a BOLT11 QR from a screenshot or uploaded image. |
| Everywhere | Face blur (MediaPipe face detector) | Privacy-preserving photo upload. |
| Reader, later | Small LLM (SmolLM2-135M, LFM2.5-350M, Gemma-3-270M) | Optional TL;DR, rewrite or "explain this" — high risk, low priority. |

---

## 4. The shortlist in detail

### 4.1 Local semantic index (examined, deferred)

**Models**

| Model | Browser download | Dims | Languages | Licence |
| --- | ---: | ---: | --- | --- |
| `all-MiniLM-L6-v2` int8 | ~22 MB | 384 | English | Apache-2.0 |
| `potion-base-8M` (Model2Vec) | ~30 MB | 256 | English | MIT |
| `bge-small-en-v1.5` int8 | ~32 MB | 384 | English | MIT |
| `EmbeddingGemma-300M` q4f16 | ~168 MB | 768/512/256/128 | 100+ | Gemma Terms |
| `gte-multilingual-base` uint8 | ~325 MB | 768 | multilingual | Apache-2.0 |

**What it unlocks**

- Search drafts, saved posts, bookmarks and recently viewed posts by meaning,
  not only by substring, entirely offline.
- "More like this" on a post without waiting for HiveSense, and for content that
  HiveSense does not index.
- Near-duplicate detection for copy-paste spam and repeated posts.
- Cluster the user's own feed or archive into themes without a server.
- A local retrieval layer for a future opt-in "ask my archive" feature.

**How it fits**

- Index only what the user opts into: drafts, saved posts, cached posts, or the
  user's own blog. Do not silently index everything.
- Store vectors in IndexedDB with `{id, type, updatedAt, vector}`. Re-index on
  `updatedAt` change; delete on remove.
- Chunk long posts by paragraph. MiniLM's 256-token window is the limiting
  factor, not storage.
- Keep the index in a worker so the main thread never blocks.
- Show index size and a Delete index action in Settings.

**Why it looked promising**

It is the least risky "AI" feature: embeddings do not generate text, cannot
hallucinate, and are easy to explain. A 22 MB English model is genuinely tiny,
and the multilingual upgrade can be a later opt-in. The corpus check above is
what moved it from "start here" to "defer".

**Caveat**

Do not index Vault plaintext persistently unless the user explicitly asks for
it. If premium content is indexed, keep the index encrypted or in memory only,
and make deletion obvious.

**Verdict (2026-12-04): defer.**

Checking the actual code before building changed the conclusion. The local
corpus is much smaller than the idea assumes:

- `MAX_DRAFTS` is 40, and drafts are the only local object that stores a full
  body (`src/services/drafts.js`).
- `MAX_BOOKMARKS` is 500, but `bookmarkRecord` stores only title, author,
  community, created and `savedAt` — no body (`src/services/bookmarks.js`).
- Snippets cap at 40 (`src/services/snippets.js`).
- Global semantic search already exists through HiveSense; local embeddings
  would not replace it.

A 22 MB embedding model plus an index is not justified for 40 drafts and 500
titles. A local full-text index (MiniSearch or FlexSearch) over the same corpus
is free, instant and good enough for "find the draft where I wrote about X".

Revisit embeddings only if Banksia adds a real personal archive — own blog
posts, bookmark excerpts and replies — and users report that keyword search
misses what they meant. That is a separate product feature, not a Phase 1
model.

---

### 4.2 Dictation and voice input

**Models**

| Model | Browser download | Languages | Licence |
| --- | ---: | --- | --- |
| Silero VAD v5 | ~1.25 MB | language-agnostic | MIT |
| Moonshine Tiny bundle | ~32.1 MB q8 | English | MIT (current models) |
| Moonshine Base | ~66.9 MB q8 (shipped) | English | MIT (current models) |
| Whisper Tiny | ~39 MB uint8 | multilingual | MIT |
| Whisper Base | ~73 MB uint8 | multilingual | MIT |

**What it unlocks**

- Push-to-talk in the composer, comment box and search field: speak, get text,
  edit before publishing.
- A real accessibility path for users who cannot comfortably type a long post.
- Silent-audio trimming with Silero VAD, so dictation starts and stops cleanly.

**How it fits**

- `MediaRecorder`/`AudioWorklet` → Silero VAD → Moonshine or Whisper worker →
  insert text at the cursor.
- Never persist the audio. Decode in memory, discard the buffer.
- Offer "Local dictation" as an explicit toggle; the mic permission prompt is
  already a strong consent moment.
- Add a small Hive vocabulary post-processor for `HIVE`, `HBD`, `Hive-Engine`,
  usernames and tag names. ASR models routinely mangle these.
- Whisper Tiny is the multilingual option; Moonshine Base is faster and more
  accurate for English short utterances.

**Why it is compelling**

It is the single best "creator toolkit" model: it removes typing from the
mobile writing flow and the audio never leaves the device. It is also the
natural companion to the existing read-aloud feature.

---

### 4.3 Local language detection

**Model**

`fastText` `lid.176.ftz` is ~0.9 MB and covers 176 languages. It is licensed
CC-BY-SA 3.0, so treat it as a licence review item. A small transformer
language-ID model is a heavier alternative (~100–300 MB) with a more permissive
licence.

**What it unlocks**

- Set the correct `lang` attribute on post and comment text, which improves
  screen-reader pronunciation, hyphenation and translation.
- Choose the right TTS voice and the right translation pair automatically.
- Suggest the interface language when a visitor's posts are mostly another
  language.
- Filter feeds/search by language locally.
- Route posts to an on-device translation offer only when needed.

**Why it is a quick win**

Under 1 MB, deterministic, no generation, and it improves three existing
features at once (accessibility, TTS, translation). It is the best
value-per-byte candidate in this document.

**Caveat**

Short posts, tag lists and code are hard to classify. Keep a confidence
threshold and fall back to "unknown" rather than guessing. The CC-BY-SA model
licence may not suit a public-domain project; check before shipping, or use a
permissive small classifier.

---

### 4.4 Local image safety (examined, deferred)

**Models**

| Model | Browser download | Licence |
| --- | ---: | --- |
| MobileNet-style NSFW classifier | ~2–5 MB quantised | check per model |
| `Falconsai/nsfw_image_detection` ViT int8 | ~86 MB | Apache-2.0 |

**What it unlocks**

- A local sensitivity score before an image is published.
- An optional feed signal: "This image may be sensitive" with a Reveal action.
- A moderation input that never uploads the image to a third party.

**How it fits**

- Advisory only. Never auto-hide, never auto-report, never make a decision the
  user cannot see or override.
- Show the score band and the model name, consistent with the existing
  explainable-moderation principle.
- Run on upload first. Running on every feed image is optional and should be
  off by default because it costs CPU.
- Pair with "always show images from this author" and "mark as sensitive" local
  overrides.

**Why it matters**

The app already has a strong local moderation story. A tiny image classifier
extends it to the one medium the current policy cannot inspect, without turning
Banksia into a censorship service.

**Verdict (2026-12-04): defer.**

The app already has cheaper, more predictable NSFW handling: `is_nsfw` on
communities, the `nsfw` tag and the moderation policy's collapse/label rules.
Feed-wide image scanning adds CPU and battery cost, false positives on art,
swimwear and medical images, and a false sense of safety when it misses. The
upload-time advisory is weak because the user can already see the image.

Keep the tag/community path. Revisit only if real users report untagged
explicit images as a problem, and then only as an upload-time advisory with a
~3 MB MobileNet, never a feed-wide scanner. Auto alt-text is the better use of
an image model because it adds something the user cannot already do.

---

### 4.5 Auto alt-text

**Models**

| Model | Browser download | Strengths | Licence |
| --- | ---: | --- | --- |
| `SmolVLM-256M-Instruct` q4f16 | ~180 MB | small general captioning | Apache-2.0 |
| `Florence-2-base-ft` q4f16 | ~213 MB | caption + OCR + detection in one model | MIT |
| `Moondream` 0.5B | ~500 MB+ | strong captioning/VQA, larger | Apache-2.0 |

**What it unlocks**

- A draft alt-text field on image upload: one or two sentences, editable before
  publish.
- OCR text for screenshots and images of text, which helps search and quoting.
- Better blog accessibility and social previews.

**How it fits**

- Generate only on request ("Suggest alt text") or after upload with a clear
  opt-in.
- Always show the draft in an editable field, labelled "Generated locally".
- Offer "This image is decorative" so users can skip alt text correctly.
- Florence-2 is attractive because one model covers captioning and OCR; SmolVLM
  is smaller and simpler.
- This is a "small but not tiny" feature. It should come after the sub-30 MB
  wins, and it needs a WebGPU path to be pleasant.

**Caveat**

VLMs hallucinate. Never auto-publish generated alt text; never claim it
describes something it cannot see. The user is the author of the description.

---

### 4.6 On-device translation

**Models**

| Model | Browser download | Coverage | Licence |
| --- | ---: | --- | --- |
| OPUS-MT pair (int8) | ~30–45 MB per pair | one direction per model | Apache-2.0 / CC-BY-4.0 per model |
| M2M100 418M | ~400 MB q8 | 100 languages | MIT |
| NLLB-200 distilled 600M | ~600 MB | 200 languages | CC-BY-NC-4.0 (avoid for commercial use) |

**What it unlocks**

- "Translate this post" in the reader, using only the languages the user has
  downloaded.
- Translate comments and replies before writing a response.
- A privacy-preserving alternative to pasting a post into a cloud translator.

**How it fits**

- Start with a small set of high-value pairs (for example en↔es, en↔pt,
  en↔fr, en↔de) rather than claiming 200 languages.
- Download on first use, per pair. Show the pair and size in the dialog.
- Cache translations per post id + target language, with a "view original"
  control.
- Translate text segments, not markdown syntax, usernames, URLs or code blocks.
- Always label the result "Machine translation" and keep the original one tap
  away.

**Caveat**

This is many small downloads rather than one tiny model, and quality varies by
pair. It is a strong fit for a global Hive audience, but it is a Phase 2
feature, not a quick win.

---

### 4.7 Local grammar and style (Harper)

**Model**

Harper is a Rust grammar checker compiled to WebAssembly, about 20 MB plus a
dictionary, Apache-2.0. It is not a neural LLM; it is fast, deterministic and
private.

**What it unlocks**

- Inline underlines and suggestions in the composer, with no network request.
- A real proofreading aid that keeps up with typing.
- A local alternative to cloud grammar tools.

**How it fits**

- English only at first; make that explicit.
- Add a Hive/crypto dictionary for `Hive`, `HBD`, `Hive-Engine`, `Keychain`,
  `HiveAuth`, `SmartLock`, usernames and tags.
- Underline, do not autocorrect. Suggestions are accepted individually.
- Disable per user and per language.

**Why it is a good early win**

It is small, fast, explainable and directly useful in the composer. It avoids
the hallucination and latency problems of a tiny LLM.

---

### 4.8 Tag and entity suggestions

**Models / techniques**

- YAKE or RAKE keyword extraction: pure JavaScript, no model download.
- Embedding similarity against the existing Hive tag/community vocabulary.
- GLiNER small v2.1 (~175 MB uint8) for zero-shot entities, if a model is
  wanted.

**What it unlocks**

- "Suggested tags" in the composer, each with a reason ("matches #photography
  at 0.82").
- Community suggestions based on the draft's topics.
- Entity suggestions for people, projects and places mentioned in a post.

**How it fits**

- Prefer the transparent version: extract keyphrases locally, then match them
  to tags that already exist on chain. No invented tags.
- The user confirms every tag. Never publish model-chosen tags.
- This is a better use of embeddings than a general chatbot.

---

### 4.9 Background removal (creator assets)

**Model**

MODNet is ~6.5M parameters, ~6.3 MB uint8, Apache-2.0. (RMBG-1.4 is better
known but has a non-commercial licence; avoid it for this project.)

**What it unlocks**

- Clean transparent logos, avatars and hero images for blogs, skins and shop
  products.
- No upload of the original image to a background-removal service.

**How it fits**

- A "Remove background" action in the image editor for logos and profile
  assets.
- Preview on a checkerboard, with undo and a download/insert action.
- Keep the original; never overwrite silently.

This is a small, delightful creator utility rather than a core feature.

---

### 4.10 Small LLM reading and writing aids (cautious)

**Models**

| Model | Browser download | Licence |
| --- | ---: | --- |
| `SmolLM2-135M-Instruct` q4f16 | ~112 MB | Apache-2.0 |
| `LFM2.5-350M` q4f16 | ~243 MB | LFM Open License |
| `Gemma-3-270M-it` q4f16 | ~260 MB | Gemma Terms |
| `Qwen3-0.6B` q4f16 | ~543 MB | Apache-2.0 |

**Possible uses**

- Title variants for a draft.
- "Make this paragraph clearer" on selected text.
- A short TL;DR or "key points" for a long post.
- Draft a reply in the user's voice, starting from their own notes.

**Why this is last**

The repository's own research already says AI summaries are off-mission for a
trustworthy explorer (`docs/dashboard-widgets-research.md`, section 9). That
judgement still holds.

There is also current evidence that sub-350 MB browser LLMs are unreliable for
retrieval-style questions. A 2026 evaluation found small browser models faithful
on only a handful of RAG questions; the failure mode is confident invention.
That is the wrong failure mode for a wallet and explorer.

If a small LLM is added at all:

- Use it only for low-stakes, user-initiated writing help, never for chain facts.
- Label output "Generated locally" and require an explicit Insert/Accept.
- Keep the prompt and output in the tab; no telemetry.
- Offer an extractive "key points" feature first: it cannot hallucinate because
  it quotes the post.
- Skip the feature entirely on devices without WebGPU or with low memory.

---

### 4.11 Local full-text search (no model)

MiniSearch or FlexSearch are small JavaScript libraries with no model download.
Over the current local corpus they give most of the practical value that the
semantic index promised:

- 40 drafts with full bodies;
- 40 snippets and templates;
- 500 bookmark titles, authors and communities;
- optionally, the posts already loaded on the current page.

That is instant, offline, private and free, with fuzzy matching, prefixes and
field boosts. It cannot do synonyms or conceptual recall, but at this corpus
size that is a smaller loss than a 22 MB model plus an index.

If the corpus later grows into a personal archive, the same search surface can
be upgraded to embeddings without changing the UI.

---

## 5. Adjacent tiny tools worth considering

These are not all neural models, but they fit the same opt-in, local-only
pattern and are cheap.

| Idea | Size | Why |
| --- | ---: | --- |
| **Secret guard** | 0 MB | Deterministic detection of WIF keys, 64-hex keys, seed phrases, `BEGIN PRIVATE KEY`, API tokens and email/phone patterns before publish. This is a safety feature, not a model. |
| **Near-duplicate detection** | 0 MB | SimHash/MinHash of post text; warn on repeat spam or plagiarism. Pair with embeddings for semantic near-dupes. |
| **QR decode** | ~1 MB | `zxing-wasm` or `jsQR` to read a BOLT11 invoice from a screenshot. Fits Lightning. |
| **Face blur** | ~1 MB | MediaPipe face detection + canvas blur before upload. A privacy feature for photos of people. |
| **OCR** | ~10–15 MB | Tesseract.js for screenshots and images of text; Florence-2 covers OCR if already loaded. |
| **Language ID** | ~1 MB | See 4.3. |

---

## 6. Ranked recommendation

Scoring is for Banksia specifically: value to existing surfaces, effort to
integrate with the TTS-style pipeline, and risk of a wrong or harmful output.

| Rank | Feature | Model(s) | Download | Value | Effort | Risk | Phase |
| ---: | --- | --- | ---: | --- | --- | --- | --- |
| 1 | Dictation | Silero VAD + Moonshine Base | ~67 MB + 2 MB VAD | High | Medium | Low | 1 |
| 2 | Grammar/style | Harper WASM | ~20 MB | Medium | Low | Low | 1 |
| 3 | Language detection | fastText LID (licence check) | ~1 MB | Medium | Low | Low | 1 |
| 4 | Secret guard | deterministic | 0 MB | High | Low | Low | 1 |
| 5 | Local full-text search | MiniSearch/FlexSearch | 0 MB | Medium | Low | Low | 1 |
| 6 | Tag suggestions | YAKE + tag matching | 0–22 MB | Medium | Low | Low | 2 |
| 7 | Auto alt-text | SmolVLM-256M or Florence-2 | ~180–213 MB | High | Medium | Medium | 2 |
| 8 | Translation | OPUS-MT pairs | ~30–45 MB/pair | High | Medium | Medium | 2 |
| 9 | Background removal | MODNet | ~6 MB | Low | Low | Low | 2 |
| 10 | OCR | Tesseract.js / Florence-2 | ~15 MB | Medium | Low | Low | 2 |
| 11 | Face blur | MediaPipe | ~1 MB | Low | Low | Low | 2 |
| 12 | Local semantic index | MiniLM/EmbeddingGemma | ~22–168 MB | Low today | High | Low | Deferred |
| 13 | Image safety advisory | MobileNet NSFW | ~3–86 MB | Low today | Medium | Medium | Deferred |
| 14 | Small LLM writing aid | SmolLM2-135M / LFM2.5-350M | ~112–243 MB | Low–Medium | High | High | 3 |

**The five I would actually ship first**

1. Dictation (~67 MB model + ~2 MB bundled VAD) — the best creator/accessibility
   feature.
2. Grammar with Harper (~20 MB) — a quiet, useful composer upgrade.
3. Language detection (~1 MB) — improves accessibility, TTS and translation
   routing immediately.
4. Secret guard (0 MB) — deterministic detection of keys and seed phrases
   before publish; high value, no model.
5. Local full-text search (0 MB) — MiniSearch/FlexSearch over drafts, snippets
   and bookmark titles; the useful half of the semantic-index idea without the
   download.

Auto alt-text and translation are the strongest Phase 2 features, but they are
"small" rather than "tiny" and need a WebGPU path to feel good. Local embeddings
and NSFW image scanning were ranked higher in the first draft; checking the
actual local corpus and the existing tag/community moderation moved both to
"deferred".

---

## 7. Proposed architecture: generalise the TTS pipeline

The TTS layer should become one consumer of a shared local-model hub, not the
only one. Suggested shape:

```
src/services/localModels/
  registry.js          # capabilities, models, sizes, licences, privacy copy
  manifests.js         # pinned files, revisions, byte counts, SHA-256
  manager.js           # download, progress, cancel, hash verify, remove
  runtime.js           # worker creation, WASM/WebGPU choice, idle unload
  storage.js           # Cache API namespaces, storage estimate, eviction
  embeddings/          # deferred; only for a future personal archive
    provider.js
    worker.js
    vectorStore.js     # IndexedDB, cosine similarity, incremental indexing
  asr/
    provider.js
    vad.worker.js
    asr.worker.js
  vision/
    caption.worker.js
    nsfw.worker.js     # deferred; tag/community metadata is the current path
  text/
    languageId.js
    grammar.js
    tags.js
```

The hub should expose a small API:

```js
const hub = createLocalModelHub()
await hub.status('asr:moonshine-tiny')     // not-downloaded | downloading | ready
await hub.download('asr:moonshine-tiny', { onProgress })
await hub.remove('asr:moonshine-tiny')
await hub.run('asr:moonshine-tiny', { audio })
```

Reuse the TTS behaviour exactly:

- registry has no model imports and no weights;
- provider and worker chunks are lazy;
- every file is pinned and hashed;
- downloads are explicit and cancellable;
- `saveData` blocks automatic downloads;
- Remove deletes the cache and flips the UI back to "Download";
- stale versions prompt instead of silently replacing.

### Settings UI

A `/settings/local-ai` page (or a Local models section in Settings) listing:

- capability, model, exact download size, languages, licence, source revision;
- status: Not downloaded / Downloading / Ready / Needs update;
- storage used and a Clear all action;
- per-capability toggles, off by default;
- the line "Runs locally; your text, images and audio never leave this device";
- a link to the source and licence.

This mirrors the TTS engine picker and should reuse its components where
possible.

### CSP and runtime

The current policy is already sufficient for most of this:

- `script-src 'wasm-unsafe-eval'` covers ONNX/WASM.
- `worker-src 'self' blob:` covers module workers.
- `connect-src https:` covers the model host.

Do not introduce COOP/COEP just for these models. Keep single-thread WASM as
the default and treat WebGPU as progressive enhancement. If multithreading is
ever enabled, the whole embed and model-host surface must be retested, as the
TTS note says.

### Storage

- One Cache API namespace per family (`banksia-tts-models-v1`,
  `banksia-local-models-v1`, …), not one giant blob.
- Exclude model paths from the service-worker precache. The existing SW already
  excludes `/statics/ort/`; model files need the same treatment.
- Vectors live in IndexedDB, not the Cache API.
- Show `navigator.storage.estimate()` usage and let the user delete a family.
- Re-check the hash or version marker before inference; a partially evicted
  model should fail closed with a re-download prompt, not a broken worker.

---

## 8. Product guardrails

These are the rules that keep the feature aligned with the app's principles.

1. **Opt-in only.** No model download on page load, route load, post render or
   service-worker install. The user chooses the capability and sees the size.
2. **One capability at a time.** Do not bundle a 200 MB VLM into "enable AI".
   Let the user download only what they will use.
3. **Label generated output.** "Generated locally", "Machine translation",
   "Suggested alt text", "Advisory signal". Never present a model output as
   chain fact.
4. **The user is the publisher.** Alt text, translations, tags and rewrites are
   drafts. The existing signing and publishing queue remains the only way
   anything reaches the chain.
5. **Moderation stays explainable.** A local classifier adds a visible signal
   and an override. It never hides content by itself.
6. **Privacy claims must be exact.** Say what stays local (text, image, audio)
   and what the network sees (model file paths). Do not say "no network" when
   the model download is a network request.
7. **Licence honesty.** Show the licence in the download dialog. Keep a
   per-model licence table. Do not ship CC-BY-NC or non-commercial weights in a
   public build without a deliberate decision.
8. **No dark patterns.** No "Enable AI" master switch that downloads everything.
   No nagging. No model telemetry.
9. **Fail soft.** If a model is missing, evicted or fails, the existing feature
   still works (keyword search, system voice, manual alt text). This is the TTS
   fallback pattern.
10. **Keep the bundle flat.** Entry shell delta should stay near zero; all model
    code and weights are lazy chunks or cached files.

---

## 9. What not to build

| Idea | Why not |
| --- | --- |
| **A general chat assistant over Hive** | Small browser LLMs are unreliable for factual retrieval; the failure mode is confident invention. Embeddings + retrieval + quoted sources are safer. |
| **A global semantic index of Hive** | Impractical to pre-process the chain, and HiveSense already covers global semantic search. A local index only makes sense for a personal corpus, which is currently too small (40 drafts, 500 metadata-only bookmarks). |
| **Feed-wide NSFW image scanning** | Community/tag metadata is cheaper and more predictable; a classifier adds CPU, false positives and a false sense of safety. Upload-time advisory only, if ever. |
| **Auto-summarised chain news or post TL;DRs by default** | The repo's own research calls this off-mission for a trustworthy explorer. If added, make it opt-in, extractive or clearly labelled. |
| **Sentiment scores, price prediction, "market mood"** | Invented authority; the chain has no sentiment ground truth. |
| **Voice cloning** | The TTS work deliberately does not expose it. Keep that stance. |
| **Automatic moderation that hides posts** | Conflicts with explainable, overrideable moderation. Advisory only. |
| **Cloud fallback for any of these** | Defeats the local-only promise and adds a content-upload path. |
| **A 1–3 B parameter "small" LLM** | Too large for the single-thread WASM baseline and not needed for the useful jobs. |
| **Auto-generated alt text published without review** | Hallucination risk and an accessibility regression if wrong. |

---

## 10. Open questions

1. **Licence policy.** Is CC-BY-SA language ID acceptable, or should the project
   stick to Apache-2.0/MIT/CC-BY-4.0 only? This decides whether fastText LID
   ships.
2. **Personal archive.** Is there enough demand for a semantic index over the
   user's own blog, bookmark excerpts and replies to justify a model? Today the
   local corpus is too small.
3. **WebGPU baseline.** Which browsers/devices get the VLM and translation
   features, and what is the WASM fallback experience?
4. **Vault interaction.** Should premium plaintext ever enter a persistent local
   index, or only an in-memory session index?
5. **Translation scope.** Which language pairs are worth the per-pair downloads
   for the current audience?
6. **Model hosting.** Move to `models.banksia.io` with the same pinned hashes, or
   keep Hugging Face as the default? TTS already supports both.
7. **Testing budget.** Which models get a real-browser smoke test like TTS, and
   which stay mock-only until a release gate?
8. **Naming and placement.** Is this "Local AI", "On-device tools" or "Local
   models"? The label shapes expectations; "Local models" is the most honest.

---

## Appendix: licence notes for the shortlist

| Model / family | Licence | Note |
| --- | --- | --- |
| all-MiniLM-L6-v2 | Apache-2.0 | Safe default for embeddings. |
| bge-small-en-v1.5 | MIT | Safe. |
| potion-base-8M | MIT | Static embeddings; very fast. |
| EmbeddingGemma-300M | Gemma Terms of Use | Not OSI; review the use restrictions. |
| gte-multilingual-base | Apache-2.0 | Safe, but 325 MB. |
| Silero VAD | MIT | Safe. |
| Moonshine | MIT (current models) | Some legacy models have different terms; pin and check. |
| Whisper | MIT | Safe. |
| OPUS-MT | Apache-2.0 or CC-BY-4.0 per model | Check each pair. |
| M2M100 | MIT | Safe, but ~400 MB. |
| NLLB-200 | CC-BY-NC-4.0 | Non-commercial; avoid for a public build. |
| fastText LID | CC-BY-SA-3.0 | Share-alike; legal review. |
| Harper | Apache-2.0 | Safe. |
| Falconsai NSFW | Apache-2.0 | Safe; 86M ViT. |
| NSFWJS / MobileNet models | MIT / check weights | Verify the underlying weights, not just the wrapper. |
| SmolVLM-256M | Apache-2.0 | Safe. |
| Florence-2 | MIT | Safe. |
| Moondream 0.5B | Apache-2.0 | Safe, but larger. |
| MODNet | Apache-2.0 | Safe. |
| RMBG-1.4 | BRIA non-commercial | Avoid for this project. |
| SmolLM2 | Apache-2.0 | Safe. |
| LFM2.5 | LFM Open License | Review conditions. |
| Gemma-3-270M | Gemma Terms of Use | Not OSI; review. |
| Qwen3-0.6B | Apache-2.0 | Safe, but 543 MB. |
| GLiNER | Apache-2.0 | Safe. |
| Piiranha | Check model card | PII detection; deterministic regex is cheaper for keys. |
| MediaPipe | Apache-2.0 | Safe. |
| Tesseract.js | Apache-2.0 | Safe. |
| zxing-wasm | Apache-2.0 | Safe. |

Sizes and licences change. Before a release that adds a model, re-check the
model card, pin the revision, record the hashes and update this table.
