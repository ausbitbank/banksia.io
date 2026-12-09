// Blog hosting constants.
//
// A blog is a reading surface for one Hive account (or a curated set of
// accounts). Its settings live in `posting_json_metadata` under the same
// `banksia.io` namespace as the profile theme, so the same posting key can
// claim and edit a blog and there is no server-side configuration database.

export const BLOG_DOMAIN = 'banksia.io'
export const BLOG_APEX_URL = 'https://banksia.io'
export const BLOG_SETTINGS_PATH = '/customise/blog'
export const BLOG_SCHEMA_VERSION = 1

// The blog object shares the 16 KB posting-metadata budget with the profile and
// theme. Blocks and custom CSS make the blog the owner's own site, so it gets a
// larger share than the original bounded theme object.
export const BLOG_MAX_BYTES = 12000
export const BLOG_MAX_BLOCKS = 10
// `BLOG_MAX_CSS` is the stored (on-chain) budget. The settings editor compresses
// CSS to gzip+base64 before saving, so a stylesheet can be much larger in the
// editor than the value it occupies in posting metadata. Plain CSS from older
// clients is still accepted up to the same stored cap.
export const BLOG_MAX_CSS = 8000
// Hard ceiling for a decompressed stylesheet. This bounds both an accidental
// paste and a hostile gzip payload read from chain.
export const BLOG_MAX_CSS_DECODED = 48000
export const BLOG_MAX_NAV = 6
export const BLOG_MAX_PINNED = 5
export const BLOG_MAX_HIDDEN_POSTS = 50
export const BLOG_MAX_HIDDEN_TAGS = 20
export const BLOG_MAX_AUTHORS = 20

// Shop bounds. These are shared by the on-chain settings validator, the
// storefront and the cart so a settings blob cannot ask the UI to render an
// unbounded list.
export const BLOG_MAX_SHOP_FEATURED = 12
export const BLOG_MAX_SHOP_TAGS = 6
export const BLOG_MAX_CART_ITEMS = 20

// Hive Open Market money and recurrence bounds. Shared by the authoring
// validator, the chain parser and checkout so one product cannot be authored,
// listed and then refused at payment time.
export const SHOP_MIN_RECURRENCE_HOURS = 24
export const SHOP_MAX_RECURRENCE_HOURS = 8760
// Hive caps a recurrent transfer's total lifetime at 730 days. Execution count
// must be derived from the recurrence, not assumed to be the maximum.
export const SHOP_MAX_RECURRENCE_DURATION_HOURS = 730 * 24
export const SHOP_MIN_SUBSCRIPTION_EXECUTIONS = 2
export const SHOP_MAX_SUBSCRIPTION_EXECUTIONS = 12
export const SHOP_MAX_PRODUCT_PRICE = 1e12

// Vault (members-only content) bounds and defaults.
//
// `blog.vault` is public advertising metadata: it names the HOM product and the
// hidden grant container. It is small on purpose, because the blog object
// shares the 12 KB budget, and it never carries entitlement or key material.
export const VAULT_SCHEMA_VERSION = 1
export const VAULT_DEFAULT_PRICE = '5.000 HBD'
export const VAULT_DEFAULT_RECURRENCE = 730
export const VAULT_DEFAULT_EXECUTIONS = 12
export const VAULT_DEFAULT_PERIOD = 'month'
export const VAULT_DEFAULT_PRODUCT_PERMLINK = 'membership'
export const VAULT_DEFAULT_CONTAINER = 'banksia-vault'
export const VAULT_MAX_PLANS = 3
export const VAULT_MAX_PLAN_DESCRIPTION = 160
export const VAULT_MAX_BYTES = 4000
export const VAULT_MAX_BULLETIN_ENTRIES = 300
export const VAULT_MAX_INLINE_CT = 40000
export const VAULT_MAX_PLAINTEXT_INLINE = 30000
export const VAULT_ALLOWED_ARCHIVE = ['all', 'current']

// Labels that must never resolve to an account blog. Some are first-level
// service hosts (`files`, `www`), some are routes the blog itself uses, and
// some are names an impersonation attempt would reach for first.
//
// Kept as one space-separated string: the icon-subset extractor treats every
// bare quoted word in `src` as a possible Material icon name, and several of
// these reserved labels collide with icon names.
const RESERVED_LABELS = 'about abuse admin api app assets auth billing blog ' +
  'cart cdn checkout contact custom-domains dashboard demo dev docs domains download downloads edge feed files ftp ' +
  'git go help imap img images internal legal link links mail media metrics ' +
  'ns1 ns2 orders origin p pay payments pop portfolio privacy proxy redirect repo robots rss ' +
  // Interface locale codes: reserve them now so a future locale subdomain or
  // path prefix can never collide with an account blog.
  'en es fr de pt ja ko zh ru uk tr id it nl pl vi ' +
  'security settings shop sitemap smtp staging static status subscribe subscriptions support terms test wallet www'

export const RESERVED_BLOG_LABELS = Object.freeze(RESERVED_LABELS.split(' '))
