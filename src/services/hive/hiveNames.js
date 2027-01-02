// Hive account-name validation.
//
// Kept local (and synchronous) because search parsing and SmartLock validation
// both need it without pulling the signing stack into their route chunks. The
// rules and messages match hive-tx's `utils.validateUsername` and the old
// `@hiveio/hive-js` implementation.

import { t } from '../../i18n'

export function validateAccountName (username) {
  if (!username || typeof username !== 'string') {
    return t('hiveNames.accountName.notEmpty')
  }
  const length = username.length
  if (length < 3) {
    return t('hiveNames.accountName.tooShort')
  }
  if (length > 16) {
    return t('hiveNames.accountName.tooLong')
  }
  const segmented = /\./.test(username)
  const ref = username.split('.')
  for (const label of ref) {
    if (!/^[a-z]/.test(label)) {
      return t(segmented ? 'hiveNames.segment.startLower' : 'hiveNames.accountName.startLower')
    }
    if (!/^[a-z0-9-]*$/.test(label)) {
      return t(segmented ? 'hiveNames.segment.allowedChars' : 'hiveNames.accountName.allowedChars')
    }
    if (!/[a-z0-9]$/.test(label)) {
      return t(segmented ? 'hiveNames.segment.endAlnum' : 'hiveNames.accountName.endAlnum')
    }
    if (label.length < 3) {
      return t(segmented ? 'hiveNames.segment.tooShort' : 'hiveNames.accountName.tooShortNoPeriod')
    }
  }
  return null
}

export function isValidAccountName (username) {
  return validateAccountName(username) === null
}
