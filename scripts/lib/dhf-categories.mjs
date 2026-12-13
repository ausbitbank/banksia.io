// Editorial categories for the DHF ledger.
//
// The chain stores receivers, not purposes. These buckets mirror the categories
// used in the community ledger review and are deliberately conservative: only
// well-known receivers are mapped; everything else falls into "Other". Keep the
// mapping in one place so the UI can say plainly that the mix is editorial.
export const DHF_OTHER_CATEGORY = 'Other'

export const DHF_CATEGORY_ORDER = [
  'Core blockchain & HAF',
  'Front-ends & social apps',
  'Wallets, keys & auth',
  'Layer 2 & payments',
  'Infrastructure, APIs & data',
  'Games',
  'Marketing & promotion',
  'Anti-abuse',
  'One-offs & corrections',
  'Charity',
  DHF_OTHER_CATEGORY
]

export const DHF_RECEIVER_CATEGORIES = {
  // Core blockchain, HAF and long-running core development.
  howo: 'Core blockchain & HAF',
  'hdev.fund': 'Core blockchain & HAF',
  hivedevfund: 'Core blockchain & HAF',
  blocktrades: 'Core blockchain & HAF',
  inertia: 'Core blockchain & HAF',
  anyx: 'Core blockchain & HAF',
  smooth: 'Core blockchain & HAF',
  'hivechain.app': 'Core blockchain & HAF',

  // Front-ends, social apps and publishing surfaces.
  'peak.open': 'Front-ends & social apps',
  'peak.proposals': 'Front-ends & social apps',
  ecency: 'Front-ends & social apps',
  'good-karma': 'Front-ends & social apps',
  'fund.dbuzz': 'Front-ends & social apps',
  dbuzz: 'Front-ends & social apps',
  leofinance: 'Front-ends & social apps',
  inleo: 'Front-ends & social apps',
  'actifit.funds': 'Front-ends & social apps',
  actifit: 'Front-ends & social apps',
  liketu: 'Front-ends & social apps',
  dapplr: 'Front-ends & social apps',
  esteemapp: 'Front-ends & social apps',
  snapie: 'Front-ends & social apps',
  worldmappin: 'Front-ends & social apps',
  superhive: 'Front-ends & social apps',
  brofund: 'Front-ends & social apps',
  vimm: 'Front-ends & social apps',
  'vimm.dhf': 'Front-ends & social apps',
  blockanarchist1: 'Front-ends & social apps',
  martibis: 'Front-ends & social apps',
  detlev: 'Front-ends & social apps',

  // Wallets, keys, auth and signing.
  keychain: 'Wallets, keys & auth',
  'steem-keychain': 'Wallets, keys & auth',
  hiveauth: 'Wallets, keys & auth',
  'hive.multisig': 'Wallets, keys & auth',
  'engrave.cold': 'Wallets, keys & auth',

  // Layer 2, smart contracts and payment rails.
  'vsc.network': 'Layer 2 & payments',
  spkproposal: 'Layer 2 & payments',
  'v4vapp.dhf': 'Layer 2 & payments',
  hivecomunitybank: 'Layer 2 & payments',
  'hive.loans': 'Layer 2 & payments',
  cczswap: 'Layer 2 & payments',
  zyptoapp: 'Layer 2 & payments',
  disregardfiat: 'Layer 2 & payments',

  // Games and gamification.
  splinterlands: 'Games',
  hashkings: 'Games',
  hivebuzz: 'Games',
  'zing.fund': 'Games',

  // Infrastructure, APIs, data and indexers.
  hivesql: 'Infrastructure, APIs & data',
  imwatsi: 'Infrastructure, APIs & data',
  netuoso: 'Infrastructure, APIs & data',
  deathwing: 'Infrastructure, APIs & data',
  mahdiyari: 'Infrastructure, APIs & data',
  hiveanalytics: 'Infrastructure, APIs & data',
  hivesearcher: 'Infrastructure, APIs & data',
  podping: 'Infrastructure, APIs & data',
  hivedebitfund: 'Infrastructure, APIs & data',
  fridaybot: 'Infrastructure, APIs & data',

  // Anti-abuse and community safety.
  hivewatchers: 'Anti-abuse',
  spaminator: 'Anti-abuse',
  themarkymark: 'Anti-abuse',
  'hive-woodpeckers': 'Anti-abuse',

  // Marketing, events and promotion.
  valueplan: 'Marketing & promotion',
  'behilarious.dhf': 'Marketing & promotion',
  lordbutterfly: 'Marketing & promotion',
  hivefest: 'Marketing & promotion',
  hivecreators: 'Marketing & promotion',
  'fullalt.dhf': 'Marketing & promotion',
  poshbot: 'Marketing & promotion',
  steemonboarding: 'Marketing & promotion',
  justineh: 'Marketing & promotion',

  // Direct charity and mutual aid.
  fundacoven: 'Charity',
  pettycash: 'Charity',
  'latino.romano': 'Charity',
  ilysarazom: 'Charity',
  amgr: 'Charity'
}

export function categoryForReceiver (receiver) {
  return DHF_RECEIVER_CATEGORIES[String(receiver || '').toLowerCase()] || DHF_OTHER_CATEGORY
}

// Some accounts run unrelated proposals. These override the receiver mapping
// for the proposal whose purpose belongs in another bucket.
export const DHF_PROPOSAL_CATEGORIES = {
  88: 'Wallets, keys & auth', // HiveSigner
  297: 'Infrastructure, APIs & data', // Hive devportal
  114: 'Infrastructure, APIs & data', // Open Search
  66: 'One-offs & corrections', // SBD peg top-up
  133: 'One-offs & corrections' // blocktrades airdrop repayment
}

export function categoryOverrideForProposal (id) {
  const proposalId = Number(id)
  if (!Number.isFinite(proposalId)) return null
  return DHF_PROPOSAL_CATEGORIES[proposalId] || null
}

export function categoryForProposal (id, receiver) {
  return categoryOverrideForProposal(id) || categoryForReceiver(receiver)
}
