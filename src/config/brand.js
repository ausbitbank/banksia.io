// Banksia brand constants.
//
// One source of truth for the product name, canonical origin and the legacy
// identifiers that must keep working after the rename. The app is served on
// both banksia.io and the original hive.ausbit.dev host; canonical URLs always
// point at banksia.io while the legacy host remains fully functional.

export const BRAND = Object.freeze({
  name: 'Banksia',
  siteName: 'Banksia',
  domain: 'banksia.io',
  url: 'https://banksia.io',
  legacyHost: 'hive.ausbit.dev',
  legacyUrl: 'https://hive.ausbit.dev',
  tagline: 'Rooted in Hive.',
  description: 'A fast, local-first explorer, wallet and creator toolkit for the Hive blockchain: blocks, accounts, posts, communities, governance, markets, tokens and Lightning.',
  shortDescription: 'A block explorer, wallet and creator toolkit for the Hive blockchain.',
  // New content is published with the Banksia app id. The legacy id is kept
  // readable so existing posts, drafts and imports still round-trip.
  appId: 'banksia.io',
  legacyAppIds: Object.freeze(['hive.ausbit.dev']),
  // The account that receives the default beneficiary share. The legacy
  // account is recognised only so an untouched old default can be migrated;
  // lists that were edited by the user are never rewritten.
  beneficiaryAccount: 'banksia-io',
  legacyBeneficiaryAccounts: Object.freeze(['ausbitbank']),
  // Theme metadata has a namespace and a schema. New themes use the Banksia
  // values; readers accept the legacy values so existing profile skins keep
  // rendering.
  themeNamespace: 'banksia.io',
  legacyThemeNamespace: 'hive.ausbit.dev',
  themeSchema: 'banksia.io/theme@1',
  legacyThemeSchema: 'hive.ausbit.dev/theme@1',
  repo: 'ausbitbank/banksia.io',
  repoUrl: 'https://github.com/ausbitbank/banksia.io',
  sourceUrl: 'https://github.com/ausbitbank/banksia.io',
  issueUrl: 'https://github.com/ausbitbank/banksia.io/issues',
  securityUrl: 'https://github.com/ausbitbank/banksia.io/security/advisories/new',
  // Official community chat. Kept here so the app, docs and metadata agree.
  discordUrl: 'https://discord.gg/wBVFKaGEuk',
  // Free-sponsor onboarding: newcomers post claim links in this channel and
  // volunteers create the accounts by hand. The URL falls back to the server
  // invite until the channel has a direct link.
  discordAccountCreationChannel: 'account-creation',
  discordAccountCreationUrl: 'https://discord.gg/wBVFKaGEuk'
})

export const SITE_NAME = BRAND.name
export const SITE_URL = BRAND.url
export const BASE_URL = BRAND.url
export const APP_ID = BRAND.appId
export const THEME_NAMESPACE = BRAND.themeNamespace
export const LEGACY_THEME_NAMESPACE = BRAND.legacyThemeNamespace
export const THEME_SCHEMA = BRAND.themeSchema
export const LEGACY_THEME_SCHEMA = BRAND.legacyThemeSchema
export const LEGACY_HOSTS = Object.freeze([BRAND.legacyHost])
export const DEFAULT_IMAGE = '/statics/og-banksia.png'
