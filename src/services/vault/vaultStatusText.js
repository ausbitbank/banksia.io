// UI-safe Vault status messages.

import { t } from '../../i18n'

export function vaultStatusMessage (code) {
  switch (code) {
    case 'no-key':
      return t('vaultStatus.subscribe')
    case 'payment-pending':
    case 'no-entry':
      return t('vaultStatus.noMembership')
    case 'device-pending':
      return t('vaultStatus.devicePending')
    case 'expired':
      return t('vaultStatus.expired')
    case 'bulletin':
      return t('vaultStatus.bulletin')
    case 'offline':
      return t('vaultStatus.offline')
    case 'signature':
      return t('vaultStatus.signature')
    case 'tampered':
      return t('vaultStatus.tampered')
    case 'wrong-key':
      return t('vaultStatus.wrongKey')
    case 'unsupported':
      return t('vaultStatus.unsupported')
    case 'reader-locked':
      return t('vaultStatus.readerLocked')
    case 'no-plan':
      return t('vaultStatus.noPlan')
    case 'unlocked':
      return t('vaultLockedSection.unlockedAnnounce')
    case 'locked':
    default:
      return t('vaultStatus.locked')
  }
}
