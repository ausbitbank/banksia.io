// Curated list discovery.
//
// Hive has no global "all mute lists" index. These are explicit seeds verified
// against the live chain on 2026-11-24, plus a live count refresh for the
// smaller lists. They are shown default-unsubscribed; subscribing is a normal
// posting-key follow operation and never automatic.

import { t } from '../../i18n'

export const DISCOVERY_LISTS = [
  {
    id: 'hiveio-blacklist',
    owner: 'hiveio',
    type: 'blacklist',
    group: 'phishing',
    get title () { return t('moderationLists.hiveio.title') },
    get description () { return t('moderationLists.hiveio.description') },
    status: 'maintained',
    get statusLabel () { return t('moderationPage.signal.safetyFloor') },
    knownCount: 40,
    asOf: '2026-12-12',
    fetchCount: true,
    defaultOn: true,
    get caution () { return t('moderationLists.hiveio.caution') }
  },
  {
    id: 'hive-blog-phishing',
    owner: 'hive.blog',
    type: 'mute',
    group: 'phishing',
    get title () { return t('moderationLists.hiveBlog.title') },
    get description () { return t('moderationLists.hiveBlog.description') },
    status: 'maintained',
    get statusLabel () { return t('moderationLists.status.maintained') },
    knownCount: 956,
    asOf: '2026-11-24',
    fetchCount: true,
    get caution () { return t('moderationLists.hiveBlog.caution') }
  },
  {
    id: 'plentyofphish',
    owner: 'plentyofphish',
    type: 'mute',
    group: 'phishing',
    get title () { return t('moderationLists.plentyOfPhish.title') },
    get description () { return t('moderationLists.plentyOfPhish.description') },
    status: 'static',
    get statusLabel () { return t('moderationLists.status.staticSource') },
    knownCount: 914,
    asOf: '2021-02-26',
    fetchCount: true,
    get caution () { return t('moderationLists.plentyOfPhish.caution') }
  },
  {
    id: 'ecency-spam',
    owner: 'ecency',
    type: 'mute',
    group: 'active',
    get title () { return t('moderationLists.ecency.title') },
    get description () { return t('moderationLists.ecency.description') },
    status: 'active',
    get statusLabel () { return t('subscriptionsPage.statusActive') },
    knownCount: 71,
    asOf: '2026-11-24',
    fetchCount: true,
    get caution () { return t('moderationLists.ecency.caution') }
  },
  {
    id: 'spaminator-blacklist',
    owner: 'spaminator',
    type: 'blacklist',
    group: 'legacy',
    get title () { return t('moderationLists.spaminator.title') },
    get description () { return t('moderationLists.spaminator.description') },
    status: 'legacy',
    get statusLabel () { return t('moderationLists.status.legacy') },
    knownCount: 35,
    asOf: '2023-03-05',
    fetchCount: true,
    get caution () { return t('moderationLists.spaminator.caution') }
  },
  {
    id: 'themarkymark-blacklist',
    owner: 'themarkymark',
    type: 'blacklist',
    group: 'advanced',
    get title () { return t('moderationLists.themarkymark.title') },
    get description () { return t('moderationLists.themarkymark.description') },
    status: 'large',
    get statusLabel () { return t('moderationLists.status.activeVeryLarge') },
    knownCount: 70963,
    asOf: '2026-11-24',
    fetchCount: false,
    supported: false,
    get unsupportedReason () { return t('moderationLists.themarkymark.unsupportedReason') },
    get caution () { return t('moderationLists.themarkymark.caution') }
  }
]

export const DISCOVERY_GROUP_LABELS = {
  get phishing () { return t('moderationLists.group.phishing') },
  get active () { return t('moderationLists.group.active') },
  get legacy () { return t('moderationLists.group.legacy') },
  get advanced () { return t('moderationLists.group.advanced') }
}

export function discoveryListById (id) {
  return DISCOVERY_LISTS.find(item => item.id === id) || null
}
