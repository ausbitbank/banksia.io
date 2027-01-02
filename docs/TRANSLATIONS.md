# Translation guide

Banksia ships sixteen interface locales: English (`en`), Spanish (`es`),
French (`fr`), German (`de`), Brazilian Portuguese (`pt`), Japanese (`ja`),
Korean (`ko`), Simplified Chinese (`zh`), Russian (`ru`), Ukrainian (`uk`),
Turkish (`tr`), Indonesian (`id`), Italian (`it`), Dutch (`nl`), Polish (`pl`)
and Vietnamese (`vi`). Interface copy is translated; posts keep the language
their author wrote.

Translation changes are welcome as focused pull requests. A good translation
keeps the same meaning, safety warning and action as the English source while
reading naturally for the locale.

## Catalog layout

- `src/i18n/messages/en.js` is the source of truth for keys and wording.
- Every other file in `src/i18n/messages/` has the same keys in the same order.
  Do not add or remove a key only in a translated file.
- A value is either a plain string or a plural object such as
  `{ one: '...', other: '...' }`. Plural categories follow the locale's
  `Intl.PluralRules` rules. Polish, Russian and Ukrainian use
  `one`/`few`/`many`/`other`; Japanese, Korean, Chinese, Indonesian, Turkish and
  Vietnamese generally use `other`. Always keep an `other` form.
- Placeholders such as `{count}`, `{account}` and `{amount}` are replaced at
  runtime. Keep every placeholder, its spelling and its count identical to
  English; do not translate placeholder names or wrap them in markup.
- `src/i18n/index.js` owns the locale registry, lazy catalog loaders, locale
  aliases and `Intl` formatting helpers (`t`, `formatNumber`, `formatDate`,
  `formatRelativeTime`). `src/i18n/quasar.js` maps each locale to a Quasar
  language pack and `src/boot/i18n.js` applies locale changes at runtime.
- `public/statics/offline-i18n.js` and `public/statics/boot-i18n.js` carry the
  small fallback strings used by the offline page and boot shell. Keep their
  locale keys aligned with the catalog when changing those strings.
- `scripts/check-i18n.mjs` enforces catalog parity, key order, value types,
  placeholders, plural `other` forms, registry/loader alignment, Quasar pack
  availability and static `t()`/`$t()` references.
- `tests/unit/i18n.spec.js` covers locale selection, catalog structure,
  interpolation, plural selection, formatting and persistence.

## Edit a translation

1. Find the English key in `src/i18n/messages/en.js` and read its full context
   in the component or service that calls it. Keep the same intent: errors,
   signing/authority warnings and confirmation dialogs must keep their exact
   force and action.
2. Edit only the matching key in `src/i18n/messages/<locale>.js`. Keep key
   order unchanged. Do not reorder keys or reformat unrelated lines.
3. Preserve placeholders, value type and plural form names. For a plural string
   keep the forms the locale already has (at minimum `one`/`few`/`many`/`other`
   where the locale uses them, and always `other`).
4. Use `t()`, `$t()` or the `Intl` helpers for dates, numbers and relative
   times in code. Do not build sentences by concatenating translated fragments
   or append English suffixes such as `s`, `min` or `ago`.
5. If a string needs new English wording or a new key, update `en.js` and all
   sixteen catalogs, plus any service/component reference, in the same change.
6. Run the checks:

   ```bash
   node scripts/check-i18n.mjs
   bun run lint
   bunx vitest run tests/unit/i18n.spec.js
   ```

   For a visible UI change, also smoke the affected route in the browser and
   run the relevant E2E spec when one exists.

## Voice and register

Use the established address style for the locale so all screens read as one
product. Do not mix formal and informal address forms in the same namespace.

| Locale | Address style | Notes |
| --- | --- | --- |
| `es` | Informal `tú` / `tus` | Use `tu`/`tus` for the reader; avoid `usted`/`sus` in interface copy. |
| `fr` | Formal `vous` / `votre` / `vos` | Keep formal `vous` across app, reminders and errors. |
| `de` | Informal `du` / `dein*` | Keep informal `du`; avoid polite `Sie`/`Ihr` in interface copy. |
| `pt` | Brazilian `você` / `seu(s)` / `sua(s)` | Neutral Brazilian Portuguese; avoid European `tu`/`teu`. |
| `it` | Informal `tu` / `tuo` | Use informal `tu`; avoid formal `Lei`. |
| `nl` | Informal `je` / `jouw` | Avoid formal `u`/`uw` in interface copy. |
| `pl` | Informal `ty` / `twój` | Avoid `Pan`/`Pani`/`Państwo` address forms. |
| `ru` | Formal `вы` / `ваш` | Avoid `ты`/`твой` in interface copy. |
| `uk` | Formal `ви` / `ваш` | Avoid `ти`/`твій` in interface copy. |
| `tr` | Formal/polite `siz` / `sizin` | Prefer `siz`; note any intentional style exception in review notes. |
| `id` | `Anda` | Consistent neutral `Anda`; avoid `kamu`/`kalian`. |
| `ja` | Polite `です` / `ます` | Avoid casual forms unless quoting a label or placeholder. |
| `ko` | Polite `합니다` / `하세요` | Use polite sentence endings throughout. |
| `zh` | Informal-neutral `你` / `你的` | Use `你` consistently; avoid mixing `您`. |
| `vi` | Neutral `bạn` | Use `bạn`; avoid `ông`/`bà`/`quý khách` address forms. |

## Terminology

Keep these conventions consistent across pages, services and notifications.
The table below records the preferred core terms for each locale; use the same
term for the same Hive concept unless a specific context genuinely requires a
different word.

| Locale | Account | Wallet | Witness | Proposal | Queue | Post |
| --- | --- | --- | --- | --- | --- | --- |
| `es` | cuenta | billetera | testigo | propuesta | cola | publicación |
| `fr` | compte | portefeuille | témoin | proposition | file d'attente | publication |
| `de` | Konto | Wallet | Witness | Proposal | Warteschlange | Beitrag |
| `pt` | conta | carteira | testemunha | proposta | fila | post |
| `it` | account | portafoglio | witness | proposta | coda | post |
| `nl` | account | portemonnee | witness / getuige | voorstel | ondertekeningswachtrij | bericht |
| `pl` | konto | portfel | świadek | propozycja | kolejka | post |
| `ru` | аккаунт | кошелёк | свидетель | предложение | очередь | пост |
| `uk` | акаунт | гаманець | свідок | пропозиція | черга | допис |
| `tr` | hesap | cüzdan | tanık | öneri / teklif | kuyruk | gönderi |
| `id` | akun | dompet | witness / saksi | proposal | antrean | postingan |
| `ja` | アカウント | ウォレット | ウィットネス | 提案 | キュー | 投稿 |
| `ko` | 계정 | 지갑 | 위트니스 | 제안 | 대기열 | 게시물 |
| `zh` | 账号 | 钱包 | 见证人 | 提案 | 队列 | 帖子 |
| `vi` | tài khoản | ví | nhân chứng | đề xuất | hàng đợi | bài viết |

Other core terms follow the same dominant convention in each catalog: `comment`,
`reply`, `blog`, `feed`, `community`, `transfer`, `savings`, `reward`, `authority`
(owner/active/posting), `key`, `recovery`, `guardian`, `moderation`,
`notification`, `widget`, `dashboard`, `swap`, `market`, `order` and `wrapped`.
The tone and terminology review normalized high-confidence outliers for
account, wallet, witness, proposal, queue, post, transaction, block, operation,
transfer, savings, reward, authority, key, recovery, guardian, Vault, Lightning,
Keepsats, swap, market/order, moderation, notification, widget/dashboard and
wrapped across the catalogs.

Known context-dependent variants are kept where the namespace genuinely uses a
different word; prefer the established local term over a new translation:

- `de`: `Witness` and `Zeuge` both appear (prefer `Witness` for Hive witnesses);
  `Proposal` and `Vorschlag` both appear; queue labels use
  `Aktionswarteschlange`/`Signaturwarteschlange`/`Signierwarteschlange`.
  `Wallet` is the established loanword in prose.
- `nl`: `wallet` and `portemonnee` coexist; `Vault` and generic `kluis` are
  distinct (product name vs generic storage); `Cross-chain swap` is a product
  label while `ruilen` is the verb.
- `it`: `witness` is the established Hive protocol term; `portafoglio` is
  preferred over the English `wallet`; `comunità` and `community` both appear.
- `id`: `witness` is the established Hive term alongside `saksi`; `proposal` is
  the finance/governance loanword; `postingan` is preferred over `kiriman`.
- `tr`: `öneri` is dominant in governance while `teklif` is used in general
  proposal copy; `işlem` is preferred for operations/transactions; `takas` and
  `swap` both appear for swaps.
- `ja`: `鍵` is preferred for public/private keys and `キー` for compound key
  names; `リカバリー` is dominant with `復旧` in a few strings.
- `ko`: `오너`/`활성`/`포스팅` are the authority role terms; `시장` and `오더북`
  are the market terms; `트랜잭션`, `위트니스`, `게시물`, `전송`, `저축`,
  `보상` and `가디언` are the canonical terms.
- `pl`: `panel` is dominant for dashboard; `Vault` and generic storage words are
  distinct; `relay` remains a product/feature loanword.
- `ru`/`uk`: `Vault`, `Lightning` and `Keepsats` are retained product/protocol
  names; `ордер` is used for market orders in both locales while shop orders
  use `заказ`/`замовлення`.
- `zh`: `你/你的` is the interface register throughout; witness, wallet and
  account terms follow the table above.
- `vi`: `nhân chứng` and `khối` are preferred for Hive witness and block; `bài
  viết` is dominant for posts, with `bài đăng` remaining in some short-form
  copy. `Magi Blocks` is a product name and stays untranslated.

Product and protocol names stay as branded terms: `Banksia`, `Banksia Guard`,
`Banksia Kit`, `Banksia Recipes`, `Hive`, `HIVE`, `HBD`, `HP`, `sats`,
`Keepsats`, `SmartLock`, `Keychain`, `HiveAuth`, `Vault` (where the locale does
not already use its established localized name), `Lightning`, `Hive Engine`,
`Wrapped`, `Snaps`, `Waves`, `Threads`, `D.Buzz`, `Magi`, `HafSQL` and
`banksia.io`. Do not translate URLs, `@handles`, `#tags`, JSON field names,
API/RPC/ID/QR/CSV/PDF and other code identifiers, keyboard shortcuts, example
inputs such as `bob, carol` or `hosting, linux`, or placeholder-only values such
as `vsc1…` and `bafy…`.

Translate ordinary interface labels even when the English word is familiar
(such as `Wallet`, `Feed`, `Transfers`, `Upvotes`, `Communities` or `Spread`)
unless the established locale convention already uses an accepted loanword.
Use the `en` key and the surrounding namespace for meaning; never translate a
technical token used in comparisons or protocol logic.

## Review checklist

Before opening a translation pull request, check:

- register matches the table above and no formal/informal forms are mixed;
- core terms match the locale's dominant terms and the glossary;
- no full English sentence or ordinary UI label was left untranslated;
- placeholders, plural form names and key order are unchanged;
- punctuation, spacing, quotes and ellipsis match the locale's conventions;
- numbers, dates, currencies and time units are localized through runtime
  helpers rather than concatenated in code;
- signing, authority, recovery, moderation and payment warnings retain their
  meaning and severity;
- `node scripts/check-i18n.mjs` and `bun run lint` pass, and the targeted i18n
  test passes.

## Adding a locale

Adding a locale touches more than one file:

1. Add `src/i18n/messages/<code>.js` with every key from `en.js` in order.
2. Add the locale to `SUPPORTED_LOCALES` and `LOCALE_ALIASES` in
   `src/i18n/index.js`, and add its lazy loader to `LOCALE_LOADERS`.
3. Add the matching Quasar pack to `QUASAR_LANG_LOADERS` in
   `src/i18n/quasar.js` and confirm the `quasar/lang/<pack>.js` file exists in
   `node_modules`.
4. Update `SUPPORTED_LOCALES` and locale-resolution expectations in
   `tests/unit/i18n.spec.js`.
5. Update the static fallback scripts (`public/statics/offline-i18n.js`,
   `public/statics/boot-i18n.js`) and the service-worker precache if a new
   catalog requires new fallback entries.
6. Run `node scripts/check-i18n.mjs`, `bun run test:affected` and the onboarding
   locale E2E spec.

Locale-prefixed routes and right-to-left locales are not yet enabled. Adding an
RTL locale requires layout, logical CSS property and E2E work in addition to a
catalog and registry entry.
