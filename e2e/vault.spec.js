import { test, expect } from './fixtures.js'
import { loginAs, readQueue, runAxe, seedDrafts, waitForApp, waitForSettledPage } from './helpers.js'
import {
  encryptPayload,
  generateReaderKeyPair,
  randomKey,
  readerKeyThumbprint,
  sealKeyring,
  wrapRingKey
} from '../src/services/vault/vaultCrypto.js'
import { buildVaultMetadata } from '../src/services/vault/vaultPayload.js'
import {
  buildBulletinSigningPayload,
  buildGrantHeader
} from '../src/services/vault/vaultGrant.js'
import { buildVaultProductMetadata } from '../src/services/vault/vaultProduct.js'
import { buildVaultShardedBulletin, planShardUpdates } from '../src/services/vault/vaultBulletin.js'
import { VAULT_STORAGE_PREFIX, createCreatorVault, encryptVault } from '../src/services/vault/vaultKeys.js'

// The production build registers a service worker on loopback. Its navigation
// fallback can answer the same-origin requests before Playwright's route mock,
// so keep service workers out of these network-mocked tests.
test.use({ serviceWorkers: 'block' })

// These fixtures describe a fixed 2026-11 billing period. Pin the browser clock
// so the dashboard's "current period" lookup and grant expiry checks do not
// drift as the real calendar advances past the fixture dates.
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-27T12:00:00Z'))
})

const BLOG = 'alice'
const PERIOD = '2026-11'
const KID = '2026-11'
const PRODUCT = 'alice/membership'
const CONTAINER = 'banksia-vault'
const PRICE = '5.000 HBD'
const TEASER = 'A public teaser for everyone.'
const PREMIUM_TEXT = 'Members-only secret: the orchid blooms at midnight, and only members may read this sentence.'
const PREMIUM_TOKEN = 'orchid blooms at midnight'
const EXPIRES = '2100-01-01T00:00:00Z'
const BULLETIN_PERMLINK = 'vault-2026-11-1'
const CREATOR_PASSPHRASE = 'correct horse battery staple'

const VAULT_SETTINGS = {
  v: 1,
  enabled: true,
  product: PRODUCT,
  container: CONTAINER,
  bulletin: { author: BLOG, permlink: BULLETIN_PERMLINK },
  price: PRICE,
  period: 'month',
  recurrence: 730,
  executions: 12,
  archive: 'all',
  watermark: true,
  productTitle: 'The Orchid Letter',
  productDescription: 'Weekly orchid field notes and the full archive.',
  benefits: ['Weekly orchid notes', 'Full archive'],
  updatedAt: '2026-11-27T09:00:00.000Z'
}

const GLOBAL_PROPS = {
  head_block_number: 1,
  head_block_id: '0000000000000000000000000000000000000000',
  time: '2026-11-27T00:00:00',
  current_witness: 'alice',
  total_vesting_fund_hive: '1.000 HIVE',
  total_vesting_shares: '1.000000 VESTS',
  hbd_interest_rate: 0
}

const BOB_ACCOUNT = {
  name: 'bob',
  created: '2025-01-01T00:00:00',
  json_metadata: '',
  posting_json_metadata: JSON.stringify({ profile: { name: 'Bob' } }),
  hbd_balance: '100.000 HBD',
  balance: '10.000 HIVE'
}

function accountFor (postingKey) {
  return {
    name: BLOG,
    created: '2025-01-01T00:00:00',
    json_metadata: '',
    posting_json_metadata: JSON.stringify({
      profile: { name: 'Alice', about: 'Writer and photographer.' },
      'banksia.io': {
        blog: {
          version: 1,
          claimed: true,
          title: 'Alice writes',
          description: 'Notes from the garden.',
          theme: 'paper',
          directory: true,
          vault: VAULT_SETTINGS
        }
      }
    }),
    posting: { weight_threshold: 1, account_auths: [], key_auths: [[postingKey, 1]] },
    memo_key: postingKey
  }
}

async function makeVaultFixture ({ tamperCiphertext = false } = {}) {
  const { PrivateKey, utils } = await import('hive-tx')
  const privateKey = PrivateKey.from(globalThis.crypto.getRandomValues(new Uint8Array(32)))
  const wif = privateKey.toString()
  const postingKey = privateKey.createPublic().toString()

  const contentKey = randomKey()
  const ringKey = randomKey()
  const keyring = { [KID]: contentKey }

  // A real creator vault whose period key matches the fixture ciphertext, so
  // edit-prefill tests can unlock it in the page.
  const creatorVault = await createCreatorVault({
    account: BLOG,
    passphrase: CREATOR_PASSPHRASE,
    now: new Date('2026-11-27T09:00:00Z')
  })
  creatorVault.keyring[KID] = contentKey
  const creatorEnvelope = await encryptVault(creatorVault, CREATOR_PASSPHRASE)

  const encrypted = await encryptPayload(PREMIUM_TEXT, contentKey, {
    blog: BLOG,
    permlink: 'members-post',
    kid: KID,
    mode: 'section'
  })
  let ct = encrypted.ct
  if (tamperCiphertext) ct = (ct.startsWith('A') ? 'B' : 'A') + ct.slice(1)

  const vaultMetadata = buildVaultMetadata({
    mode: 'section',
    kid: KID,
    iv: encrypted.iv,
    ct,
    hash: encrypted.hash,
    bytes: encrypted.bytes,
    tier: 'member',
    price: PRICE,
    product: PRODUCT,
    container: CONTAINER,
    paywall: {
      title: 'Read the rest of this post',
      body: 'Members get every premium post and the full archive.',
      benefits: ['Every members-only post', 'The full members-only archive']
    }
  })

  const premiumPost = {
    author: BLOG,
    permlink: 'members-post',
    title: 'The orchid notes',
    body: TEASER + '\n\n<!--banksia:vault-->',
    created: '2026-11-20T10:00:00',
    depth: 0,
    json_metadata: JSON.stringify({
      app: 'banksia.io',
      format: 'markdown',
      tags: ['garden'],
      banksia_vault: vaultMetadata
    })
  }

  const productMetadata = buildVaultProductMetadata(VAULT_SETTINGS)
  const productPost = {
    author: BLOG,
    permlink: 'membership',
    title: VAULT_SETTINGS.productTitle,
    body: 'Weekly orchid field notes and the full archive.',
    created: '2026-11-18T10:00:00',
    depth: 0,
    json_metadata: JSON.stringify({ ...productMetadata, app: 'banksia.io', format: 'markdown' })
  }

  return {
    privateKey,
    utils,
    wif,
    postingKey,
    contentKey,
    ringKey,
    keyring,
    encrypted,
    vaultMetadata,
    premiumPost,
    productPost,
    creatorEnvelope,
    creatorVault,
    account: accountFor(postingKey)
  }
}

async function makeReaderKey () {
  const pair = await generateReaderKeyPair()
  return { pair, readerKey: pair.publicKeyB64 }
}

async function buildSignedBulletin (fixture, readers, { expires = EXPIRES } = {}) {
  const entries = []
  for (const reader of readers) {
    const readerKey = reader.readerKey || reader.publicKeyB64
    const rkt = reader.rkt
    const header = buildGrantHeader(
      { rkt, tier: 'member', expires },
      { blog: BLOG, period: PERIOD, tier: 'member' }
    )
    const wrapped = await wrapRingKey(fixture.ringKey, readerKey, header)
    entries.push({ rkt, ...wrapped, tier: 'member', expires })
  }
  const sealed = await sealKeyring(fixture.keyring, fixture.ringKey, { blog: BLOG, period: PERIOD })
  const bulletin = {
    v: 1,
    blog: BLOG,
    period: PERIOD,
    seq: 1,
    issued: '2026-11-27T09:00:00.000Z',
    keyring: sealed,
    entries,
    claims: [],
    signer: BLOG,
    delegation: null
  }
  bulletin.sig = await fixture.utils.signMessage(await buildBulletinSigningPayload(bulletin), fixture.privateKey)
  const post = {
    author: BLOG,
    permlink: BULLETIN_PERMLINK,
    parent_author: BLOG,
    parent_permlink: CONTAINER,
    depth: 1,
    title: '',
    body: 'Vault grant bulletin.',
    created: '2026-11-27T09:00:00',
    json_metadata: JSON.stringify({ app: 'banksia.io', banksia_vault_bulletin: bulletin })
  }
  return { bulletin, post }
}

async function buildSignedShardedBulletin (fixture, readers, { expires = EXPIRES } = {}) {
  const canonicalExpires = new Date(expires).toISOString()
  const entries = []
  for (const reader of readers) {
    const readerKey = reader.readerKey || reader.publicKeyB64
    const header = buildGrantHeader(
      { rkt: reader.rkt, tier: 'member', expires: canonicalExpires },
      { blog: BLOG, period: PERIOD, tier: 'member' }
    )
    const wrapped = await wrapRingKey(fixture.ringKey, readerKey, header)
    entries.push({ rkt: reader.rkt, ...wrapped, expires: canonicalExpires })
  }
  const plan = await planShardUpdates({
    blog: BLOG,
    period: PERIOD,
    shardCount: 8,
    entries,
    existingShards: []
  })
  const bulletin = await buildVaultShardedBulletin({
    blog: BLOG,
    period: PERIOD,
    seq: 1,
    keyring: fixture.keyring,
    ringKey: fixture.ringKey,
    shardCount: 8,
    shards: plan.descriptors,
    signer: BLOG,
    issued: '2026-11-27T09:00:00.000Z',
    signAdapter: {
      sign: async text => fixture.utils.signMessage(text, fixture.privateKey)
    }
  })
  const post = {
    author: BLOG,
    permlink: BULLETIN_PERMLINK,
    parent_author: BLOG,
    parent_permlink: CONTAINER,
    depth: 1,
    title: '',
    body: 'Vault grant shards.',
    created: '2026-11-27T09:00:00',
    json_metadata: JSON.stringify({ app: 'banksia.io', banksia_vault_bulletin: bulletin })
  }
  const shardPosts = plan.shards.map(shard => ({
    author: BLOG,
    permlink: shard.permlink,
    parent_author: BLOG,
    parent_permlink: CONTAINER,
    depth: 1,
    title: '',
    body: '',
    created: '2026-11-27T09:00:00',
    json_metadata: JSON.stringify({ app: 'banksia.io', banksia_vault_shard: shard.object })
  }))
  return { bulletin, post, shardPosts }
}

function readerKeyWithThumbprint () {
  return makeReaderKey().then(async ({ pair, readerKey }) => ({
    pair,
    readerKey,
    rkt: await readerKeyThumbprint(readerKey)
  }))
}

function makeState (fixture) {
  return {
    accounts: { alice: fixture.account, bob: BOB_ACCOUNT },
    profile: {
      name: BLOG,
      metadata: {
        profile: { name: 'Alice', about: 'Writer and photographer.' }
      }
    },
    posts: {
      'members-post': fixture.premiumPost,
      membership: fixture.productPost
    },
    replies: { [CONTAINER]: [] },
    histories: { alice: [], bob: [] },
    recurrent: { alice: [], bob: [] },
    rcAccounts: {},
    accountPosts: { alice: [fixture.premiumPost, fixture.productPost] }
  }
}

async function mockHive (page, state) {
  await page.route(/^https:\/\/api\.hive\.blog(?:\/.*)?$/, async route => {
    const request = route.request()
    if (request.method() !== 'POST') return route.continue()
    let body
    try {
      body = JSON.parse(request.postData() || '{}')
    } catch {
      return route.continue()
    }
    const params = Array.isArray(body.params) ? body.params : []
    let result
    switch (body.method) {
      case 'condenser_api.get_accounts': {
        const names = Array.isArray(params[0]) ? params[0] : params
        result = names
          .map(name => state.accounts[String(name || '').toLowerCase()] || null)
          .filter(Boolean)
        break
      }
      case 'condenser_api.get_content':
        result = state.posts[params[1]] || null
        break
      case 'condenser_api.get_content_replies':
        result = state.replies[params[1]] || []
        break
      case 'rc_api.find_rc_accounts': {
        const rcParams = body.params && typeof body.params === 'object' && !Array.isArray(body.params)
          ? body.params
          : {}
        const names = Array.isArray(rcParams.accounts)
          ? rcParams.accounts
          : (params[0] && Array.isArray(params[0].accounts) ? params[0].accounts : [])
        result = {
          rc_accounts: names.map(name => state.rcAccounts[name] || {
            account: name,
            max_rc: '1000000000',
            rc_manabar: {
              current_mana: '1000000000',
              last_update_time: String(Math.floor(Date.now() / 1000))
            }
          })
        }
        break
      }
      case 'condenser_api.get_account_history':
        result = state.histories[params[0]] || []
        break
      case 'condenser_api.find_recurrent_transfers':
        result = state.recurrent[params[0]] || []
        break
      case 'condenser_api.get_dynamic_global_properties':
        result = GLOBAL_PROPS
        break
      case 'bridge.get_profile':
        result = state.profile
        break
      case 'bridge.get_account_posts':
        result = state.accountPosts[(params[0] && params[0].account) || ''] ||
          state.accountPosts[BLOG] ||
          []
        break
      case 'bridge.get_post':
        result = state.posts[params[0] && params[0].permlink] || null
        break
      default:
        result = null
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ jsonrpc: '2.0', id: body.id || 1, result })
    })
  })
}

async function seedReaderKey (page) {
  return page.evaluate(async () => {
    const pair = await crypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      ['deriveBits']
    )
    const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', raw))
    const rkt = [...digest.slice(0, 8)]
      .map(byte => byte.toString(16).padStart(2, '0'))
      .join('')
    const b64 = btoa(String.fromCharCode(...raw))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '')
    const publicKeyB64 = 'p256:' + b64
    const record = {
      id: 'alice\u0000bob',
      blog: 'alice',
      publicKeyB64,
      privateKey: pair.privateKey,
      rkt,
      createdAt: new Date().toISOString(),
      account: 'bob'
    }
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open('banksia-vault', 2)
      request.onupgradeneeded = () => {
        const db = request.result
        if (!db.objectStoreNames.contains('reader-keys')) {
          db.createObjectStore('reader-keys', { keyPath: 'blog' })
        }
        if (!db.objectStoreNames.contains('reader-keys-by-account')) {
          db.createObjectStore('reader-keys-by-account', { keyPath: 'id' })
        }
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    await new Promise((resolve, reject) => {
      const transaction = database.transaction('reader-keys-by-account', 'readwrite')
      transaction.objectStore('reader-keys-by-account').put(record)
      transaction.oncomplete = () => {
        database.close()
        resolve()
      }
      transaction.onerror = () => reject(transaction.error)
    })
    return { publicKeyB64, rkt }
  })
}

async function clickMemberAction (page, action, account = 'bob') {
  const row = page.locator('.vault-table').first().locator('tbody tr')
    .filter({ hasText: '@' + account }).first()
  await row.getByRole('button', { name: 'Actions for @' + account }).click()
  await page.locator('.q-menu').last().getByText(action, { exact: true }).click()
}

async function axeAtBothWidths (page, label) {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport)
    await waitForSettledPage(page)
    const violations = await runAxe(page)
    expect(violations, label + ' at ' + viewport.width + 'px').toEqual([])
  }
}

function storageLeak (page, secret) {
  return page.evaluate(value => {
    const entries = []
    for (const store of [localStorage, sessionStorage]) {
      for (let index = 0; index < store.length; index += 1) {
        const key = store.key(index)
        entries.push(key, store.getItem(key))
      }
    }
    return JSON.stringify(entries).includes(value)
  }, secret)
}

function vaultHistoryRow ({ index, trxId, readerKey, sub, type = 'fill_recurrent_transfer', timestamp, from = 'bob' }) {
  const memo = JSON.stringify({
    product: PRODUCT,
    quantity: 1,
    banksia: { v: 1, plan: 'member', reader_key: readerKey, sub, gift_for: null }
  })
  const body = type === 'transfer'
    ? { from, to: BLOG, amount: PRICE, memo }
    : { from, to: BLOG, amount: PRICE, memo, remaining_executions: 11 }
  return [index, { trx_id: trxId, timestamp, op: [type, body] }]
}

test('locked premium post shows a paywall and never renders plaintext', async ({ page }) => {
  const fixture = await makeVaultFixture()
  const state = makeState(fixture)
  await mockHive(page, state)
  await page.goto('/@alice/members-post', { waitUntil: 'domcontentloaded' })

  await expect(page.locator('.banksia-locked')).toBeVisible()
  await expect(page.getByText(TEASER)).toBeVisible()
  await expect(page.locator('.banksia-locked__title')).toBeVisible()

  const html = await page.content()
  expect(html).not.toContain(PREMIUM_TOKEN)
  expect(html).not.toContain(PREMIUM_TEXT)
  expect(await page.locator('body').innerText()).not.toContain(PREMIUM_TOKEN)

  const rawJsonLd = JSON.parse(await page.locator('#page-json-ld').textContent())
  // The post page emits an array with the Article plus a BreadcrumbList.
  const jsonLd = Array.isArray(rawJsonLd)
    ? rawJsonLd.find(node => node['@type'] === 'Article')
    : rawJsonLd
  expect(jsonLd.isAccessibleForFree).toBe(false)
  expect(jsonLd.hasPart).toMatchObject({
    '@type': 'WebPageElement',
    isAccessibleForFree: false,
    cssSelector: '.banksia-locked'
  })

  await axeAtBothWidths(page, 'locked premium post')
})

test('the blog home advertises membership and labels locked posts', async ({ page }) => {
  const fixture = await makeVaultFixture()
  const state = makeState(fixture)
  await mockHive(page, state)

  await page.goto('http://alice.localhost:4173/', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.blog-membership')).toBeVisible()
  await expect(page.locator('#blog-membership-title')).toHaveText('The Orchid Letter')
  await expect(page.locator('.blog-membership')).toContainText('5.000 HBD')
  await expect(page.locator('.blog-membership')).toContainText('per month')
  await expect(page.getByRole('link', { name: 'Become a member' }))
    .toHaveAttribute('href', 'https://banksia.io/subscribe?blog=alice&product=alice%2Fmembership')
  await expect(page.locator('.blog-card__members').first()).toContainText('Members')

  await page.goto('http://alice.localhost:4173/about', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.blog-membership')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Become a member' }))
    .toHaveAttribute('href', 'https://banksia.io/subscribe?blog=alice&product=alice%2Fmembership')

  await axeAtBothWidths(page, 'blog membership home')
})

test('the apex account page advertises the blog membership', async ({ page }) => {
  const fixture = await makeVaultFixture()
  const state = makeState(fixture)
  await mockHive(page, state)

  await page.goto('/@alice', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.account-membership')).toBeVisible()
  await expect(page.locator('.account-membership')).toContainText('The Orchid Letter')
  await expect(page.locator('.account-membership')).toContainText('5.000 HBD')
  await expect(page.locator('.account-membership')).toContainText('every month')
  await expect(page.getByRole('link', { name: 'Become a member' }))
    .toHaveAttribute('href', '/subscribe?blog=alice&product=alice/membership')
  await expect(page.getByRole('link', { name: 'See what’s included' }))
    .toHaveAttribute('href', '/@alice/membership')
  await axeAtBothWidths(page, 'account membership')
})

test('a logged-out reader is offered sign-in and account creation', async ({ page }) => {
  const fixture = await makeVaultFixture()
  const state = makeState(fixture)
  await mockHive(page, state)

  await page.goto('/subscribe?blog=alice&product=alice%2Fmembership', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('#main-content').getByRole('button', { name: 'Sign in' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Create a free Hive account' }))
    .toHaveAttribute('href', '/join')
  await expect(page.getByRole('button', { name: /^Pay / })).toBeDisabled()
})

test('a subdomain blog is read-only and sends members to the apex', async ({ page }) => {
  const fixture = await makeVaultFixture()
  const state = makeState(fixture)
  await mockHive(page, state)

  await page.goto('http://alice.localhost:4173/members-post', { waitUntil: 'domcontentloaded' })

  await expect(page.locator('.banksia-locked')).toBeVisible()
  await expect(page.getByText(TEASER)).toBeVisible()
  expect(await page.content()).not.toContain(PREMIUM_TOKEN)
  expect(await page.locator('body').innerText()).not.toContain(PREMIUM_TOKEN)

  const apexLink = page.locator('.banksia-locked a.banksia-locked__button--primary')
  await expect(apexLink).toHaveText('Read on Banksia')
  await expect(apexLink).toHaveAttribute('href', 'https://banksia.io/@alice/members-post')
  await expect(page.getByText(/read-only/i)).toBeVisible()
  await expect(page.getByRole('button', { name: /Subscribe/ })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Use this device' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Already a member? Restore access' })).toHaveCount(0)

  await axeAtBothWidths(page, 'read-only blog premium post')
})

test('a signed-in member can authorize this device with a public key only', async ({ page }) => {
  const fixture = await makeVaultFixture()
  const state = makeState(fixture)
  loginAs(page, 'bob', 'keychain')
  await mockHive(page, state)

  await page.goto('/@alice/members-post', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.banksia-locked')).toBeVisible()
  const useDevice = page.getByRole('button', { name: 'Use this device' })
  await expect(useDevice).toBeVisible()
  await expect(useDevice).toBeEnabled()
  await useDevice.click()
  await expect(page.getByText(/Device request queued/)).toBeVisible()

  const queue = await readQueue(page)
  const item = (queue && Array.isArray(queue.items) ? queue.items : [])
    .find(entry => entry[2] && entry[2][0] === 'account_update2')
  expect(item).toBeTruthy()
  expect(item[0]).toBe('bob')
  expect(item[1]).toBe('posting')
  const [name, operation] = item[2]
  expect(name).toBe('account_update2')
  expect(operation.account).toBe('bob')
  expect(operation.json_metadata).toBe('')
  const metadata = JSON.parse(operation.posting_json_metadata)
  const keys = metadata['banksia.io'].reader.devices.alice
  expect(keys).toHaveLength(1)
  expect(keys[0]).toMatch(/^p256:[A-Za-z0-9_-]{40,120}$/)
  expect(operation.posting_json_metadata).not.toMatch(/private|secret|passphrase/i)
})

test('a valid grant unlocks once, persists across reloads and leaks nothing to storage', async ({ page }) => {
  const fixture = await makeVaultFixture()
  const state = makeState(fixture)
  loginAs(page, 'bob', 'keychain')
  await mockHive(page, state)
  await page.goto('/about', { waitUntil: 'domcontentloaded' })

  const reader = await seedReaderKey(page)
  const { post } = await buildSignedBulletin(fixture, [reader], { expires: EXPIRES })
  state.posts[BULLETIN_PERMLINK] = post
  state.replies[CONTAINER] = [post]

  await page.goto('/@alice/members-post', { waitUntil: 'domcontentloaded' })
  await expect(page.getByText(PREMIUM_TOKEN)).toBeVisible()
  await expect(page.getByText(PREMIUM_TOKEN)).toHaveCount(1)
  await expect(page.locator('.banksia-unlocked__badge')).toHaveText('Member')
  await expect(page.locator('.banksia-unlocked__watermark').first()).toContainText('Licensed to @bob')
  await expect(page.locator('.banksia-unlocked__watermark').first()).toContainText(PERIOD)
  await expect(page.locator('.banksia-unlocked__announce')).toHaveText('Members-only content unlocked.')
  await expect(page.getByRole('link', { name: 'Manage membership' })).toHaveAttribute('href', '/subscriptions')
  await expect(page.locator('.banksia-unlocked')).toHaveAttribute('aria-live', 'polite')
  await expect(page.locator('.banksia-locked')).toHaveCount(0)

  expect(await storageLeak(page, PREMIUM_TOKEN)).toBe(false)

  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.getByText(PREMIUM_TOKEN)).toBeVisible()
  await expect(page.locator('.banksia-unlocked__badge')).toHaveText('Member')
  expect(await storageLeak(page, PREMIUM_TOKEN)).toBe(false)

  // Logging out must not leave the decrypted post open on a shared browser.
  // `loginAs` seeds sessionStorage on every navigation, so add a later init
  // script that clears it after the login seed has run.
  await page.addInitScript(() => {
    sessionStorage.removeItem('loggedInUser')
    sessionStorage.removeItem('loginType')
  })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await waitForApp(page)
  await expect(page.getByText(PREMIUM_TOKEN)).toHaveCount(0)
  await expect(page.locator('.banksia-locked')).toBeVisible()
})

test('an expired grant keeps the paywall and explains the membership ended', async ({ page }) => {
  const fixture = await makeVaultFixture()
  const state = makeState(fixture)
  loginAs(page, 'bob', 'keychain')
  await mockHive(page, state)
  await page.goto('/about', { waitUntil: 'domcontentloaded' })

  const reader = await seedReaderKey(page)
  const { post } = await buildSignedBulletin(fixture, [reader], { expires: '2026-11-01T00:00:00Z' })
  state.posts[BULLETIN_PERMLINK] = post
  state.replies[CONTAINER] = [post]

  await page.goto('/@alice/members-post', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.banksia-locked')).toBeVisible()
  await expect(page.getByText(/membership ended/i)).toBeVisible()
  expect(await page.content()).not.toContain(PREMIUM_TOKEN)
})

test('a tampered ciphertext fails closed with a safe error', async ({ page }) => {
  const fixture = await makeVaultFixture({ tamperCiphertext: true })
  const state = makeState(fixture)
  loginAs(page, 'bob', 'keychain')
  await mockHive(page, state)
  await page.goto('/about', { waitUntil: 'domcontentloaded' })

  const reader = await seedReaderKey(page)
  const { post } = await buildSignedBulletin(fixture, [reader])
  state.posts[BULLETIN_PERMLINK] = post
  state.replies[CONTAINER] = [post]

  await page.goto('/@alice/members-post', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.banksia-locked')).toBeVisible()
  await expect(page.getByText(/could not be unlocked/i)).toBeVisible()
  expect(await page.content()).not.toContain(PREMIUM_TOKEN)
})

test('subscribe refuses to start a second membership for an existing member', async ({ page }) => {
  const fixture = await makeVaultFixture()
  const state = makeState(fixture)
  loginAs(page, 'bob', 'keychain')
  await mockHive(page, state)
  await page.goto('/about', { waitUntil: 'domcontentloaded' })

  const reader = await seedReaderKey(page)
  const { post } = await buildSignedBulletin(fixture, [reader], { expires: EXPIRES })
  state.posts[BULLETIN_PERMLINK] = post
  state.replies[CONTAINER] = [post]

  await page.goto('/subscribe?blog=alice&product=alice%2Fmembership', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: /already a member/i })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Pay / })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Manage membership' })).toBeVisible()
})

test('subscribe warns when the account already pays for the membership', async ({ page }) => {
  const fixture = await makeVaultFixture()
  const state = makeState(fixture)
  state.recurrent.bob = [{
    from: 'bob',
    to: 'alice',
    amount: '5.000 HBD',
    recurrence: 730,
    executions: 12,
    memo: JSON.stringify({ product: 'alice/membership', quantity: 1 })
  }]
  loginAs(page, 'bob', 'keychain')
  await mockHive(page, state)

  await page.goto('/subscribe?blog=alice&product=alice%2Fmembership', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: /already have a recurring payment/i })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Pay / })).toHaveCount(0)
})

test('subscribe warns when the wallet is short of HBD', async ({ page }) => {
  const fixture = await makeVaultFixture()
  const state = makeState(fixture)
  state.accounts.bob = { ...BOB_ACCOUNT, hbd_balance: '0.001 HBD' }
  loginAs(page, 'bob', 'keychain')
  await mockHive(page, state)

  await page.goto('/subscribe?blog=alice&product=alice%2Fmembership', { waitUntil: 'domcontentloaded' })
  await expect(page.getByText(/Your wallet shows 0\.001 HBD/i)).toBeVisible()
  await expect(page.getByText(/Add HBD before paying/i)).toBeVisible()
})

test('subscribe warns when resource credits are low', async ({ page }) => {
  const fixture = await makeVaultFixture()
  const state = makeState(fixture)
  state.rcAccounts.bob = {
    account: 'bob',
    max_rc: '1000000',
    rc_manabar: {
      current_mana: '1000',
      last_update_time: String(Math.floor(Date.now() / 1000))
    }
  }
  loginAs(page, 'bob', 'keychain')
  await mockHive(page, state)

  await page.goto('/subscribe?blog=alice&product=alice%2Fmembership', { waitUntil: 'domcontentloaded' })
  await expect(page.getByText(/about 0% resource credits/i)).toBeVisible()
  await expect(page.getByText(/payment may fail to broadcast/i)).toBeVisible()
})

test('subscribe queues exactly one active recurrent transfer with the public reader key', async ({ page }) => {
  const fixture = await makeVaultFixture()
  const state = makeState(fixture)
  loginAs(page, 'bob', 'keychain')
  await page.addInitScript(() => {
    window.hive_keychain = {
      requestHandshake: callback => callback({ success: true }),
      requestBroadcast: (_account, _operations, _keyType, callback) => {
        callback({ success: true, result: { id: 'fake-subscribe-tx', tx_id: 'fake-subscribe-tx' } })
      }
    }
  })
  await mockHive(page, state)

  await page.goto('/subscribe?blog=alice&product=alice%2Fmembership&redirect=%2F%40alice%2Fmembers-post', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.subscribe-title')).toHaveText('The Orchid Letter')
  await expect(page.locator('.subscribe-head')).toContainText('Weekly orchid field notes and the full archive.')
  await expect(page.locator('.subscribe-benefits')).toContainText('Weekly orchid notes')
  await expect(page.locator('.subscribe-benefits')).toContainText('Full archive')
  await expect(page.locator('.subscribe-price')).toHaveText(PRICE)
  await expect(page.locator('.subscribe-plan .subscribe-muted')).toContainText('every month')

  await axeAtBothWidths(page, 'subscribe')

  await page.getByRole('checkbox').click()
  const payButton = page.getByRole('button', { name: /Pay .* every month/ })
  await expect(payButton).toBeEnabled()
  await payButton.click()

  // The payment form is consumed once the operation is queued. Leaving the
  // acknowledgement checkbox live let its visual state drift from the payment
  // that was actually approved.
  await expect(page.locator('.subscribe-terms')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Choose how to pay' })).toHaveCount(0)
  await expect(page.locator('.subscribe-queued-summary')).toContainText('Recurring payment')

  const queue = await readQueue(page)
  expect(queue.items).toHaveLength(1)
  const [owner, authority, operation] = queue.items[0]
  expect(owner).toBe('bob')
  expect(authority).toBe('active')
  expect(operation[0]).toBe('recurrent_transfer')
  expect(operation[1]).toMatchObject({
    to: BLOG,
    amount: PRICE,
    recurrence: 730,
    executions: 12
  })

  const memo = JSON.parse(operation[1].memo)
  expect(memo.product).toBe(PRODUCT)
  expect(memo.banksia.reader_key).toMatch(/^p256:[A-Za-z0-9_-]{40,120}$/)
  expect(operation[1].memo).not.toMatch(/private|secret|passphrase|mnemonic/i)
  expect(operation[1].memo).not.toMatch(/\b5[HJK][1-9A-HJ-NP-Za-km-z]{49}\b/)

  // After the creator issues this reader's grant, "Back to the blog post" must
  // return to the post the reader started from, not the membership product.
  const readerKey = memo.banksia.reader_key
  const grantReader = { readerKey, rkt: await readerKeyThumbprint(readerKey) }
  const { post: grantPost } = await buildSignedBulletin(fixture, [grantReader])
  state.posts[BULLETIN_PERMLINK] = grantPost
  state.replies[CONTAINER] = [grantPost]
  const back = page.getByRole('link', { name: 'Back to the blog post' })
  await expect(back).toBeVisible({ timeout: 20000 })
  await expect(back).toHaveAttribute('href', '/@alice/members-post')
})

test('subscribe reports a failed queue item and offers retry', async ({ page, context }) => {
  const fixture = await makeVaultFixture()
  const state = makeState(fixture)
  loginAs(page, 'bob', 'keychain')
  await mockHive(page, state)

  await page.goto('/subscribe?blog=alice&product=alice%2Fmembership', { waitUntil: 'domcontentloaded' })
  await page.getByRole('checkbox').click()
  await context.setOffline(true)
  await page.getByRole('button', { name: /^Pay / }).click()

  await expect(page.getByRole('heading', { name: 'Payment was not sent' })).toBeVisible()
  await expect(page.locator('.subscribe-status')).toContainText('offline')
  await expect(page.getByRole('button', { name: 'Retry payment' })).toBeVisible()
  await context.setOffline(false)
})

test('creator dashboard derives subscribers, revenue and masked keys', async ({ page }) => {
  const fixture = await makeVaultFixture()
  const state = makeState(fixture)
  const first = await readerKeyWithThumbprint()
  const second = await readerKeyWithThumbprint()
  const { post } = await buildSignedBulletin(fixture, [
    { readerKey: first.readerKey, rkt: first.rkt },
    { readerKey: second.readerKey, rkt: second.rkt }
  ])
  state.posts[BULLETIN_PERMLINK] = post
  state.replies[CONTAINER] = [post]
  state.histories[BLOG] = [
    vaultHistoryRow({
      index: 1,
      trxId: 'pay-transfer',
      readerKey: first.readerKey,
      sub: 'transferreader0001',
      type: 'transfer',
      timestamp: '2026-11-20T10:00:00'
    }),
    vaultHistoryRow({
      index: 2,
      trxId: 'pay-fill',
      readerKey: second.readerKey,
      sub: 'fillreader0000001',
      timestamp: '2026-11-24T10:00:00'
    })
  ]
  loginAs(page, 'alice', 'keychain')
  await mockHive(page, state)
  await page.goto('/settings/blog/vault', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.vault-title')).toContainText('Creator dashboard')
  await expect(page.locator('#vault-delivery-title')).toContainText(/watched by this tab|watch after you unlock|manual/i)
  await expect(page.locator('.vault-jump')).toBeVisible()
  await expect(page.locator('.vault-next__title')).toContainText('Unlock or import your vault')
  await expect(page.getByRole('button', { name: 'Go to unlock' })).toBeVisible()
  await expect(page.locator('.vault-auto__status')).toContainText('vault locked')
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible()

  const activeCard = page.locator('.vault-card').filter({ hasText: 'Active members' })
  await expect(activeCard.locator('.vault-metric')).toHaveText('2')
  await expect(page.locator('.vault-card').filter({ hasText: 'Next renewal' })).toContainText('@bob')
  await expect(page.getByRole('heading', { name: 'Membership levels' })).toBeVisible()
  const levelTable = page.locator('.vault-level-table')
  await expect(levelTable.locator('tbody tr')).toHaveCount(1)
  await expect(levelTable.locator('tbody tr').first()).toContainText('The Orchid Letter')
  await expect(levelTable.locator('tbody tr').first()).toContainText('10.000 HBD')
  await expect(page.getByRole('heading', { name: 'Subscribers' })).toBeVisible()
  await expect(page.locator('.vault-table').first().locator('tbody tr')).toHaveCount(2)
  await expect(page.locator('.vault-table').first().locator('tbody tr').first()).toContainText('@bob')
  const memberSearch = page.getByLabel('Search members')
  await memberSearch.fill('@bob')
  await expect(page.locator('.vault-table').first().locator('tbody tr')).toHaveCount(2)
  await memberSearch.fill(first.rkt.slice(0, 6))
  await expect(page.locator('.vault-table').first().locator('tbody tr')).toHaveCount(1)
  await memberSearch.fill('')
  await expect(page.locator('.vault-table').first().locator('tbody tr')).toHaveCount(2)
  await expect(page.getByRole('button', { name: 'Download payments CSV' })).toBeEnabled()
  await expect(page.getByRole('button', { name: 'Members CSV' })).toBeEnabled()
  await expect(page.getByRole('heading', { name: 'Premium content' })).toBeVisible()
  await expect(page.locator('.vault-error')).toHaveCount(0)

  // The row action must do something even while the vault is locked: tell the
  // creator to unlock instead of silently selecting the row.
  await clickMemberAction(page, 'Re-issue access')
  await expect(page.locator('.vault-banner--warning')).toContainText('Unlock the vault')

  const html = await page.content()
  expect(html).not.toContain(fixture.wif)
  expect(html).not.toContain(fixture.contentKey)
  expect(html).not.toContain(fixture.ringKey)
  expect(html).not.toContain('BEGIN PRIVATE KEY')

  await axeAtBothWidths(page, 'vault dashboard')
})

test('creator dashboard discovers payments that arrive after load', async ({ page }) => {
  const fixture = await makeVaultFixture()
  const state = makeState(fixture)
  const reader = await readerKeyWithThumbprint()
  state.histories[BLOG] = []
  loginAs(page, 'alice', 'keychain')
  await mockHive(page, state)

  await page.goto('/settings/blog/vault', { waitUntil: 'domcontentloaded' })
  const table = page.locator('.vault-table').first()
  await expect(page.getByRole('heading', { name: 'Subscribers' })).toBeVisible()
  await expect(table).toContainText('No members yet')

  // The dashboard is already open; a new payment now arrives on chain.
  state.histories[BLOG].push(vaultHistoryRow({
    index: 1,
    trxId: 'pay-after-load',
    readerKey: reader.readerKey,
    sub: 'afterloadreader01',
    type: 'transfer',
    timestamp: '2026-11-26T10:00:00'
  }))
  await page.getByRole('button', { name: 'Check now' }).click()

  await expect(table).not.toContainText('No members yet')
  await expect(table.locator('tbody tr').first()).toContainText('@bob')
  await expect(page.getByText('Last payment check:')).not.toContainText('not yet')
  await expect(page.getByRole('heading', { name: 'Activity' })).toBeVisible()
  await expect(page.locator('.vault-activity')).toContainText('New member payment')
})

test('creator dashboard reports payments that could not be applied', async ({ page }) => {
  const fixture = await makeVaultFixture()
  const state = makeState(fixture)
  const reader = await readerKeyWithThumbprint()
  state.histories[BLOG] = [
    vaultHistoryRow({
      index: 1,
      trxId: 'pay-duplicate',
      readerKey: reader.readerKey,
      sub: 'duplicatereader1',
      type: 'transfer',
      timestamp: '2026-11-20T10:00:00'
    }),
    vaultHistoryRow({
      index: 2,
      trxId: 'pay-duplicate',
      readerKey: reader.readerKey,
      sub: 'duplicatereader1',
      type: 'transfer',
      timestamp: '2026-11-21T10:00:00'
    })
  ]
  loginAs(page, 'alice', 'keychain')
  await mockHive(page, state)

  await page.goto('/settings/blog/vault', { waitUntil: 'domcontentloaded' })
  const section = page.locator('section').filter({ hasText: 'Payments needing attention' })
  await expect(section.getByRole('heading', { name: 'Payments needing attention' })).toBeVisible()
  await expect(section).toContainText('Already used for a grant')
  await expect(section.getByRole('link', { name: /pay-dup/ })).toBeVisible()

  await section.getByRole('button', { name: /Dismiss payment/ }).click()
  await expect(section).toContainText('All 1 dismissed payment')
  await expect(section.getByRole('button', { name: 'Restore dismissed' })).toBeVisible()
  await section.getByRole('button', { name: 'Restore dismissed' }).click()
  await expect(section).toContainText('Already used for a grant')
})

test('creator can revoke and restore a member', async ({ page }) => {
  const fixture = await makeVaultFixture()
  const state = makeState(fixture)
  const reader = await readerKeyWithThumbprint()
  state.histories[BLOG] = [
    vaultHistoryRow({
      index: 1,
      trxId: 'pay-revoke',
      readerKey: reader.readerKey,
      sub: 'revokereader00001',
      type: 'transfer',
      timestamp: '2026-11-20T10:00:00'
    })
  ]
  loginAs(page, 'alice', 'keychain')
  await mockHive(page, state)

  await page.goto('/settings/blog/vault', { waitUntil: 'domcontentloaded' })
  await clickMemberAction(page, 'Revoke access')
  const revoke = page.getByRole('dialog').filter({ hasText: 'Revoke access for @bob?' })
  await expect(revoke).toContainText('recurring payment is not cancelled')
  await revoke.getByRole('button', { name: 'Revoke access', exact: true }).click()

  await expect(page.locator('.vault-table').first()).toContainText('Blocked')
  await expect(page.locator('.vault-banner--warning')).toContainText('Unlock the vault')
  expect(await page.evaluate(() => localStorage.getItem('banksia_vault_blocks:alice')))
    .toContain('bob')
  const revokeQueue = await readQueue(page)
  const revokeUpdate = revokeQueue.items
    .map(item => item[2])
    .filter(operation => operation && operation[0] === 'account_update2')
    .pop()
  const revokedMetadata = JSON.parse(revokeUpdate[1].posting_json_metadata)
  expect(revokedMetadata['banksia.io'].blog.vault.revoked).toEqual(['bob'])

  await clickMemberAction(page, 'Restore access')
  const restore = page.getByRole('dialog').filter({ hasText: 'Restore access for @bob?' })
  await restore.getByRole('button', { name: 'Restore access', exact: true }).click()

  await expect(page.locator('.vault-table').first()).not.toContainText('Blocked')
  await page.locator('.vault-table').first()
    .getByRole('button', { name: 'Actions for @bob' }).click()
  await expect(page.locator('.q-menu').last()).toContainText('Re-issue access')
  await page.keyboard.press('Escape')
  expect(await page.evaluate(() => localStorage.getItem('banksia_vault_blocks:alice')))
    .toBeNull()
  const restoreQueue = await readQueue(page)
  const restoreUpdate = restoreQueue.items
    .map(item => item[2])
    .filter(operation => operation && operation[0] === 'account_update2')
    .pop()
  const restoredMetadata = JSON.parse(restoreUpdate[1].posting_json_metadata)
  expect(restoredMetadata['banksia.io'].blog.vault.revoked).toBeUndefined()
})

test('revoking a member publishes a bulletin without their key', async ({ page }) => {
  const fixture = await makeVaultFixture()
  const state = makeState(fixture)
  const bob = await readerKeyWithThumbprint()
  const carol = await readerKeyWithThumbprint()
  state.histories[BLOG] = [
    vaultHistoryRow({
      index: 1,
      trxId: 'pay-bob',
      readerKey: bob.readerKey,
      sub: 'revokebob00000001',
      type: 'transfer',
      timestamp: '2026-11-20T10:00:00'
    }),
    vaultHistoryRow({
      index: 2,
      trxId: 'pay-carol',
      readerKey: carol.readerKey,
      sub: 'revokecarol000001',
      type: 'transfer',
      timestamp: '2026-11-21T10:00:00',
      from: 'carol'
    })
  ]
  loginAs(page, 'alice', 'keychain')
  await page.addInitScript(({ key, envelope }) => {
    localStorage.setItem(key, envelope)
  }, {
    key: VAULT_STORAGE_PREFIX + BLOG,
    envelope: JSON.stringify(fixture.creatorEnvelope)
  })
  await page.exposeFunction('__signVaultPayload', payload =>
    fixture.utils.signMessage(payload, fixture.privateKey))
  await page.addInitScript(() => {
    window.hive_keychain = {
      requestSignBuffer: (_account, message, _keyType, callback) => {
        window.__signVaultPayload(message)
          .then(signature => callback({ success: true, result: signature }))
          .catch(error => callback({ success: false, message: String((error && error.message) || error) }))
      }
    }
  })
  await mockHive(page, state)

  await page.goto('/settings/blog/vault', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: 'Unlock the vault' })).toBeVisible()
  await page.getByRole('switch', { name: 'Keep this tab watching' }).click()
  await page.getByLabel('Vault passphrase').fill(CREATOR_PASSPHRASE)
  await page.getByRole('button', { name: 'Unlock vault' }).click()
  await expect(page.locator('.vault-banner--ok')).toContainText('Vault unlocked')

  await clickMemberAction(page, 'Revoke access')
  const dialog = page.getByRole('dialog').filter({ hasText: 'Revoke access for @bob?' })
  await dialog.getByRole('button', { name: 'Revoke access', exact: true }).click()
  await expect(page.locator('.vault-banner--ok')).toContainText('Access update queued without @bob')

  const queue = await readQueue(page)
  const bulletins = queue.items
    .map(item => item[2])
    .filter(operation => operation && operation[0] === 'comment')
    .map(operation => {
      try {
        return JSON.parse(operation[1].json_metadata || '{}').banksia_vault_bulletin
      } catch {
        return null
      }
    })
    .filter(Boolean)
  expect(bulletins).toHaveLength(1)
  expect(bulletins[0].entries).toHaveLength(1)
  expect(bulletins[0].entries[0].rkt).toBe(carol.rkt)
})

test('creator dashboard opens member details and uses cards on mobile', async ({ page }) => {
  const fixture = await makeVaultFixture()
  const state = makeState(fixture)
  const reader = await readerKeyWithThumbprint()
  state.histories[BLOG] = [
    vaultHistoryRow({
      index: 1,
      trxId: 'pay-details',
      readerKey: reader.readerKey,
      sub: 'detailreader00001',
      type: 'transfer',
      timestamp: '2026-11-20T10:00:00'
    })
  ]
  loginAs(page, 'alice', 'keychain')
  await mockHive(page, state)

  await page.goto('/settings/blog/vault', { waitUntil: 'domcontentloaded' })
  await clickMemberAction(page, 'Details')
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: '@bob' })).toBeVisible()
  await expect(dialog.getByRole('heading', { name: 'Payment history' })).toBeVisible()
  await expect(dialog).toContainText('5.000 HBD')
  await dialog.getByRole('button', { name: 'Close member details' }).click()

  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.locator('.vault-table-wrap--members')).toBeHidden()
  await expect(page.locator('.vault-member-card').first()).toBeVisible()
  await page.getByRole('button', { name: 'Member details for @bob' }).click()
  await expect(page.getByRole('dialog').getByRole('heading', { name: '@bob' })).toBeVisible()
})

test('creator can queue a refund for a member payment', async ({ page }) => {
  const fixture = await makeVaultFixture()
  const state = makeState(fixture)
  const reader = await readerKeyWithThumbprint()
  state.histories[BLOG] = [
    vaultHistoryRow({
      index: 1,
      trxId: 'pay-refund',
      readerKey: reader.readerKey,
      sub: 'refundreader0001',
      type: 'transfer',
      timestamp: '2026-11-20T10:00:00'
    })
  ]
  loginAs(page, 'alice', 'keychain')
  await mockHive(page, state)

  await page.goto('/settings/blog/vault', { waitUntil: 'domcontentloaded' })
  await clickMemberAction(page, 'Refund')
  const dialog = page.getByRole('dialog').filter({ hasText: 'Refund @bob?' })
  await expect(dialog).toContainText('Access is not revoked')
  await dialog.getByRole('button', { name: 'Queue refund' }).click()

  const queue = await readQueue(page)
  expect(queue).not.toBeNull()
  const transfer = queue.items
    .map(item => item[2])
    .find(operation => operation && operation[0] === 'transfer')
  expect(transfer[1]).toMatchObject({
    from: BLOG,
    to: 'bob',
    amount: PRICE,
    memo: 'Banksia Vault refund'
  })
})

test('creator dashboard merges registered device keys into the subscriber row', async ({ page }) => {
  const fixture = await makeVaultFixture()
  const state = makeState(fixture)
  const reader = await readerKeyWithThumbprint()
  const device = await makeReaderKey()
  state.accounts.bob = {
    ...BOB_ACCOUNT,
    posting_json_metadata: JSON.stringify({
      'banksia.io': {
        reader: { v: 1, devices: { [BLOG]: [device.readerKey] } }
      }
    })
  }
  const { post } = await buildSignedBulletin(fixture, [{ readerKey: reader.readerKey, rkt: reader.rkt }])
  state.posts[BULLETIN_PERMLINK] = post
  state.replies[CONTAINER] = [post]
  state.histories[BLOG] = [
    vaultHistoryRow({
      index: 1,
      trxId: 'pay-device',
      readerKey: reader.readerKey,
      sub: 'devicereader00001',
      type: 'transfer',
      timestamp: '2026-11-25T10:00:00'
    })
  ]
  loginAs(page, 'alice', 'keychain')
  await mockHive(page, state)

  await page.goto('/settings/blog/vault', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: 'Subscribers' })).toBeVisible()
  const table = page.locator('.vault-table').first()
  await expect(table.locator('tbody tr')).toHaveCount(1)
  await expect(table.locator('tbody tr').first()).toContainText('2 devices')
  await expect(table.locator('tbody tr').first()).toContainText('not granted')
})

test('creator dashboard re-issues a member grant from the row action', async ({ page }) => {
  const fixture = await makeVaultFixture()
  const state = makeState(fixture)
  const reader = await readerKeyWithThumbprint()
  state.histories[BLOG] = [
    vaultHistoryRow({
      index: 1,
      trxId: 'pay-reissue',
      readerKey: reader.readerKey,
      sub: 'reissuereader0001',
      type: 'transfer',
      timestamp: '2026-11-20T10:00:00'
    })
  ]
  loginAs(page, 'alice', 'keychain')
  await page.addInitScript(({ key, envelope }) => {
    localStorage.setItem(key, envelope)
  }, {
    key: VAULT_STORAGE_PREFIX + BLOG,
    envelope: JSON.stringify(fixture.creatorEnvelope)
  })
  await page.exposeFunction('__signVaultPayload', payload =>
    fixture.utils.signMessage(payload, fixture.privateKey))
  await page.addInitScript(() => {
    window.hive_keychain = {
      requestSignBuffer: (account, message, keyType, callback) => {
        window.__signVaultPayload(message)
          .then(signature => callback({ success: true, result: signature }))
          .catch(error => callback({ success: false, message: String(error && error.message || error) }))
      }
    }
  })
  await mockHive(page, state)

  await page.goto('/settings/blog/vault', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: 'Unlock the vault' })).toBeVisible()
  // Keep the automatic passer from racing this deliberate one-row action.
  await page.getByRole('switch', { name: 'Keep this tab watching' }).click()
  await page.getByLabel('Vault passphrase').fill(CREATOR_PASSPHRASE)
  await page.getByRole('button', { name: 'Unlock vault' }).click()
  await expect(page.locator('.vault-banner--ok')).toContainText('Vault unlocked')

  const table = page.locator('.vault-table').first()
  await expect(table.locator('tbody tr')).toHaveCount(1)
  await clickMemberAction(page, 'Re-issue access')

  await expect(page.locator('.vault-banner--ok')).toContainText('Re-issued @bob')
  const queue = await readQueue(page)
  expect(queue).not.toBeNull()
  const bulletins = queue.items
    .map(item => item[2])
    .filter(operation => operation && operation[0] === 'comment')
    .map(operation => {
      try {
        return JSON.parse(operation[1].json_metadata || '{}').banksia_vault_bulletin
      } catch {
        return null
      }
    })
    .filter(Boolean)
  expect(bulletins).toHaveLength(1)
  expect(bulletins[0].entries).toHaveLength(1)
  expect(bulletins[0].entries[0].rkt).toBe(reader.rkt)

  await page.locator('details.vault-advanced-tools > summary').click()
  await page.getByRole('button', { name: 'Lock vault now' }).click()
  await expect(page.getByRole('heading', { name: 'Unlock the vault' })).toBeVisible()
})

test('creator dashboard hides owner controls from a read-only viewer', async ({ page }) => {
  const fixture = await makeVaultFixture()
  const state = makeState(fixture)
  const reader = await readerKeyWithThumbprint()
  state.histories[BLOG] = [
    vaultHistoryRow({
      index: 1,
      trxId: 'pay-readonly',
      readerKey: reader.readerKey,
      sub: 'readonlyreader001',
      type: 'transfer',
      timestamp: '2026-11-20T10:00:00'
    })
  ]
  loginAs(page, 'bob', 'keychain')
  await mockHive(page, state)

  await page.goto('/settings/blog/vault?account=' + BLOG, { waitUntil: 'domcontentloaded' })
  await expect(page.getByText(/viewing @alice read-only/i)).toBeVisible()
  await expect(page.locator('.vault-table').first()).toContainText('@bob')
  await expect(page.getByLabel('Vault passphrase')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Update member access' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Re-issue access for @bob' })).toHaveCount(0)
})

test('creator dashboard reads a v2 sharded bulletin without fetching every shard', async ({ page }) => {
  const fixture = await makeVaultFixture()
  const state = makeState(fixture)
  const reader = await readerKeyWithThumbprint()
  const { post, shardPosts } = await buildSignedShardedBulletin(fixture, [{
    readerKey: reader.readerKey,
    rkt: reader.rkt
  }])
  state.posts[BULLETIN_PERMLINK] = post
  for (const shard of shardPosts) state.posts[shard.permlink] = shard
  state.replies[CONTAINER] = [post, ...shardPosts]
  state.histories[BLOG] = [
    vaultHistoryRow({
      index: 1,
      trxId: 'pay-sharded',
      readerKey: reader.readerKey,
      sub: 'shardedreader0001',
      type: 'transfer',
      timestamp: '2026-11-25T10:00:00'
    })
  ]
  loginAs(page, 'alice', 'keychain')
  await mockHive(page, state)

  await page.goto('/settings/blog/vault', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: 'Member access' })).toBeVisible()
  const memberAccess = page.locator('section[aria-labelledby="vault-bulletins-title"]')
  await memberAccess.getByText('Technical details', { exact: true }).click()
  await expect(page.getByText('sharded (v2)')).toBeVisible()
  await expect(page.locator('.vault-table').first().locator('tbody tr')).toHaveCount(1)
  await expect(page.locator('.vault-table').first().locator('tbody tr').first()).toContainText('expires')
})

test('reader subscriptions show the plan, next payment and an open-transfer cancel', async ({ page }) => {
  const fixture = await makeVaultFixture()
  const state = makeState(fixture)
  const reader = await readerKeyWithThumbprint()
  const row = vaultHistoryRow({
    index: 1,
    trxId: 'pay-fill',
    readerKey: reader.readerKey,
    sub: 'fillreader0000001',
    timestamp: '2026-11-24T10:00:00'
  })
  const memo = JSON.parse(row[1].op[1].memo)
  state.histories.bob = [row]
  state.recurrent.bob = [{
    id: 501,
    trigger_date: '2026-12-24T10:00:00',
    from: 'bob',
    to: BLOG,
    amount: PRICE,
    memo: JSON.stringify(memo),
    recurrence: 730,
    remaining_executions: 11,
    pair_id: 0
  }]
  loginAs(page, 'bob', 'keychain')
  await mockHive(page, state)

  await page.goto('/subscriptions', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.subs-item-title')).toContainText(/membership/i)
  await expect(page.locator('.subs-pill')).toHaveText('Active')
  await expect(page.locator('.subs-item')).toContainText(PRICE + ' every 30.4 days')
  await expect(page.locator('.subs-facts').first()).toContainText('Next payment')
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Add reminder' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Download receipt/ }).first()).toBeVisible()
  await expect(page.locator('.subs-table').first().locator('tbody tr')).toHaveCount(1)

  await axeAtBothWidths(page, 'subscriptions')

  await page.getByRole('button', { name: 'Cancel' }).click()
  const dialog = page.getByRole('dialog').filter({ hasText: 'zero-amount' })
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('Access continues')
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(dialog).toBeHidden()
})

test('reader subscriptions empty state offers recovery actions', async ({ page }) => {
  const fixture = await makeVaultFixture()
  const state = makeState(fixture)
  loginAs(page, 'bob', 'keychain')
  await mockHive(page, state)

  await page.goto('/subscriptions', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: 'No memberships yet' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Check order history' })).toHaveAttribute('href', '/orders')
  await expect(page.getByText('No reader keys on this device yet', { exact: false })).toBeVisible()
  await axeAtBothWidths(page, 'subscriptions empty')
})

test('a plan with access but no open transfer hides the cancel button', async ({ page }) => {
  const fixture = await makeVaultFixture()
  const state = makeState(fixture)
  const reader = await readerKeyWithThumbprint()
  const row = vaultHistoryRow({
    index: 1,
    trxId: 'pay-fill',
    readerKey: reader.readerKey,
    sub: 'fillreader0000001',
    timestamp: '2026-11-24T10:00:00'
  })
  state.histories.bob = [row]
  state.recurrent.bob = []
  loginAs(page, 'bob', 'keychain')
  await mockHive(page, state)

  await page.goto('/subscriptions', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.subs-item-title')).toContainText(/membership/i)
  await expect(page.locator('.subs-pill')).toHaveText('Active')
  await expect(page.getByRole('button', { name: 'Cancel' })).toHaveCount(0)
  await expect(page.locator('.subs-status')).toContainText('Access ends')
  await expect(page.locator('.subs-status')).toContainText('No renewal is scheduled')
  await axeAtBothWidths(page, 'subscriptions without open transfer')
})

test('composer exposes the membership marker, lock controls and size meter', async ({ page }) => {
  const fixture = await makeVaultFixture()
  const state = makeState(fixture)
  loginAs(page, 'alice', 'keychain')
  await seedDrafts(page, [{
    id: 'e2e-vault-draft',
    owner: 'alice',
    title: 'Members draft',
    body: 'A public teaser line.\n\n<!--banksia:vault-->\n\n' + PREMIUM_TEXT,
    tags: ['hive'],
    community: '',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    vault: { enabled: true, mode: 'section' }
  }])
  await mockHive(page, state)

  await page.goto('/compose/e2e-vault-draft', { waitUntil: 'domcontentloaded' })
  await waitForApp(page)

  await expect(page.getByLabel('Post title')).toHaveValue('Members draft')
  await expect(page.getByRole('heading', { name: 'Members-only content' })).toBeVisible()
  await expect(page.getByText('Paid posts', { exact: true }).first()).toBeVisible()
  await expect(page.getByLabel('Disable members-only content')).toBeChecked()
  await expect(page.getByRole('button', { name: 'Start paid part here' })).toBeEnabled()
  await expect(page.getByRole('button', { name: 'Preview what members see' })).toBeEnabled()
  await expect(page.locator('.compose-vault__size')).toContainText('Ready to encrypt this paid part')
  await expect(page.locator('.compose-vault__advanced')).toContainText('bytes of members-only text')

  const body = await page.getByLabel('Post body in Markdown').inputValue()
  expect(body).toContain('<!--banksia:vault-->')
  expect(body).toContain(PREMIUM_TOKEN)
})

test('editing a premium post loads the decrypted members-only text after unlock', async ({ page }) => {
  const fixture = await makeVaultFixture()
  const state = makeState(fixture)
  loginAs(page, 'alice', 'keychain')
  await page.addInitScript(({ key, envelope }) => {
    localStorage.setItem(key, envelope)
  }, {
    key: VAULT_STORAGE_PREFIX + BLOG,
    envelope: JSON.stringify(fixture.creatorEnvelope)
  })
  await mockHive(page, state)

  await page.goto('/compose?edit=@' + BLOG + '/members-post', { waitUntil: 'domcontentloaded' })
  await waitForApp(page)

  await expect(page.getByText(/encrypted members-only content/i)).toBeVisible()
  await expect(page.locator('.compose-vault__edit-notice')).toContainText('Members-only content is encrypted')
  const lockedBody = await page.getByLabel('Post body in Markdown').inputValue()
  expect(lockedBody).toContain('<!--banksia:vault-->')
  expect(lockedBody).not.toContain(PREMIUM_TEXT)

  const unlock = page.locator('.compose-vault__unlock')
  await unlock.getByLabel('Content passphrase').fill(CREATOR_PASSPHRASE)
  await unlock.getByRole('button', { name: 'Unlock', exact: true }).click()
  await expect(page.locator('.compose-vault__status')).toContainText('Ready to encrypt paid content')

  await expect.poll(async () => page.getByLabel('Post body in Markdown').inputValue())
    .toContain(PREMIUM_TEXT)
  const body = await page.getByLabel('Post body in Markdown').inputValue()
  expect(body).toContain(TEASER)
  expect(body.indexOf('<!--banksia:vault-->')).toBeLessThan(body.indexOf(PREMIUM_TEXT))
})
