import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { Quasar } from 'quasar'

const HOST = 'blog.alice.example'
const PRODUCT_REF = 'banksia-io/custom-domain'
const OLD_PAID_THROUGH = '2027-01-01T00:00:00.000Z'
const NEW_PAID_THROUGH = '2027-01-31T00:00:00.000Z'

const addToQueue = vi.fn()
const fetchPostContent = vi.fn()
const fetchAccount = vi.fn()

vi.mock('src/stores/hive', () => ({
  useHiveStore: () => ({ user: { username: 'alice' }, addToQueue })
}))

vi.mock('src/services/chain/chainData', () => ({ fetchAccount, fetchPostContent }))

vi.mock('src/utils/pageMeta', () => ({ setPageMeta: vi.fn() }))

const ACCOUNT = {
  name: 'alice',
  posting_json_metadata: JSON.stringify({
    profile: { name: 'Alice' },
    'banksia.io': {
      blog: {
        version: 1,
        claimed: true,
        customDomain: HOST
      }
    }
  })
}

const CLAIM = {
  host: HOST,
  account: 'alice',
  status: 'active',
  paidThrough: OLD_PAID_THROUGH,
  degradedAt: '',
  cutoffAt: '',
  dnsOk: true,
  dnsCheckedAt: '2026-12-04T00:00:00.000Z',
  dnsError: '',
  product: PRODUCT_REF,
  price: 3,
  lastPaidAt: '2026-12-01T00:00:00.000Z',
  createdAt: '2026-11-30T00:00:00.000Z',
  updatedAt: '2026-12-04T00:00:00.000Z'
}

const CONFIG = {
  v: 1,
  seller: 'banksia-io',
  product: PRODUCT_REF,
  products: [
    { id: 'monthly', label: 'Monthly', product: PRODUCT_REF, oneTime: false }
  ],
  cnameTarget: 'domains.banksia.io',
  ingressIpv4: ['203.0.113.10'],
  ingressIpv6: [],
  recurrenceHours: 730,
  executions: 24,
  graceHours: 24,
  cutoffDays: 7,
  retainDays: 30
}

const PRODUCT_POST = {
  author: 'banksia-io',
  permlink: 'custom-domain',
  title: 'Custom domain',
  json_metadata: JSON.stringify({
    content_type: 'product',
    version: 0.1,
    currency: 'HIVE:HBD',
    price: 3,
    subscription: 1,
    subscription_recurrence: 730,
    status: 1,
    tags: ['custom-domain', 'hosting', 'service'],
    banksia_custom_domain: {
      v: 1,
      plan: 'domain',
      recurrence: 730,
      executions: 24
    }
  })
}

function json (value) {
  return {
    ok: true,
    status: 200,
    json: async () => value
  }
}

function mockApi (statusClaims) {
  let statusIndex = 0
  globalThis.fetch = vi.fn(async url => {
    const target = String(url)
    if (target.endsWith('/config')) return json(CONFIG)
    if (target.includes('/list?')) return json({ ok: true, claims: [CLAIM] })
    if (target.includes('/status?')) {
      const claim = statusClaims[Math.min(statusIndex, statusClaims.length - 1)]
      statusIndex += 1
      return json({ ok: true, claim })
    }
    return json({ ok: true })
  })
}

async function mountPage () {
  const Page = (await import('../../src/pages/domains.vue')).default
  const wrapper = mount(Page, {
    global: {
      plugins: [[Quasar, {}]],
      mocks: {
        $route: { query: { account: 'alice' } },
        $hive: { api: { callAsync: vi.fn(async () => []) } }
      },
      stubs: { RouterLink: true }
    }
  })
  await flushPromises()
  return wrapper
}

describe('custom domains page renewal', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    delete globalThis.fetch
  })

  it('keeps polling after a manual renewal until the paid-through date advances', async () => {
    vi.useFakeTimers()
    fetchAccount.mockResolvedValue(ACCOUNT)
    fetchPostContent.mockResolvedValue(PRODUCT_POST)
    mockApi([CLAIM, { ...CLAIM, paidThrough: NEW_PAID_THROUGH }])

    const wrapper = await mountPage()
    expect(wrapper.vm.selectedClaim).toMatchObject({ host: HOST, paidThrough: OLD_PAID_THROUGH })

    wrapper.vm.renewAccepted = true
    wrapper.vm.renewManually()
    expect(addToQueue).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(10_000)
    expect(wrapper.vm.statusTimer).not.toBeNull()
    expect(wrapper.vm.selectedClaim.paidThrough).toBe(OLD_PAID_THROUGH)

    await vi.advanceTimersByTimeAsync(10_000)
    expect(wrapper.vm.statusTimer).toBeNull()
    expect(wrapper.vm.selectedClaim.paidThrough).toBe(NEW_PAID_THROUGH)
    expect(wrapper.vm.notice).toContain('Renewal confirmed')

    wrapper.unmount()
  })
})
