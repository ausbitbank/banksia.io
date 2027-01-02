import { hive } from 'src/services/hive/hive'
import { t } from 'src/i18n'
import {
  fetchAccount,
  fetchAccounts,
  fetchCommunity,
  fetchFollowCount,
  fetchGlobalProps
} from '../../services/chain/chainData'

export async function getAccount (account, { force = false, throwOnError = false } = {}) {
  if (!account) return
  try {
    const data = await fetchAccount(account, { force })
    if (data) this.updateAccountData(data)
  } catch (error) {
    console.error(t('hiveStore.failedProfile'))
    // Most callers fire-and-forget; only opt-in callers surface the failure.
    if (throwOnError) throw error
  }
}

export async function getAccounts (accounts, { force = false } = {}) {
  if (!accounts?.length) return
  try {
    const response = await fetchAccounts(accounts, { force })
    response?.forEach(account => this.updateAccountData(account))
  } catch {
    console.error(t('hiveStore.failedProfiles'))
  }
}

export async function getGlobalProps ({ force = false } = {}) {
  try {
    this.updateGlobalProps(await fetchGlobalProps({ force }))
  } catch {
    console.error(t('hiveStore.failedGlobalProps'))
  }
}

export async function getCommunityInfo (username, { force = false } = {}) {
  try {
    const info = await fetchCommunity(username, this.user.username, { force })
    if (info?.name) this.updateCommunityInfo(info)
    return info || null
  } catch {
    console.error(t('hiveStore.failedCommunityInfo'))
    return null
  }
}

export async function getCommunitySubscriptions (username) {
  const params = { account: username }
  try {
    this.updateCommunitySubscriptions(await hive.api.callAsync('bridge.list_all_subscriptions', params))
  } catch {
    console.error(t('hiveStore.failedCommunitySubscriptions'))
  }
}

export async function getFollowCount (username, { force = false } = {}) {
  try {
    this.updateFollowCount(await fetchFollowCount(username, { force }))
  } catch {
    console.error(t('hiveStore.failedFollowCount'))
  }
}
