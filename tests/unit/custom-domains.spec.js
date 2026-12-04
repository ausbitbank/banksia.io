import { describe, expect, it } from 'vitest'
import {
  buildCustomDomainManualPayment,
  buildCustomDomainMemo,
  buildCustomDomainPaymentOperations,
  buildCustomDomainRecurringOperation,
  customDomainRecurringPlan,
  buildCustomDomainProductMetadata,
  buildCustomDomainProductOperation,
  customDomainAccess,
  customDomainDnsInstructions,
  customDomainDnsMatches,
  customDomainLifecycle,
  customDomainPaymentSummary,
  formatHbdAmount,
  maxCustomDomainExecutions,
  normalizeCustomHost,
  parseCustomDomainMemo,
  parseCustomDomainProduct,
  projectCustomDomainPaidThrough
} from '../../src/services/customDomains'

const SELLER = 'banksia-io'
const HOST = 'blog.alice.example'

function productPost (overrides = {}) {
  const metadata = buildCustomDomainProductMetadata({
    price: '5.000 HBD',
    recurrenceHours: 730,
    executions: 24,
    ...overrides
  })
  return {
    author: SELLER,
    permlink: 'custom-domain',
    title: 'Custom domain for your Banksia blog',
    json_metadata: JSON.stringify(metadata)
  }
}

describe('custom domain host validation', () => {
  it('accepts subdomains and apexes but rejects host-based services and IPs', () => {
    expect(normalizeCustomHost('blog.ausbit.dev')).toBe('blog.ausbit.dev')
    expect(normalizeCustomHost('ausbit.dev')).toBe('ausbit.dev')
    expect(normalizeCustomHost('BLOG.Example.COM.')).toBe('blog.example.com')
    expect(normalizeCustomHost('https://blog.example.com/path')).toBe('blog.example.com')

    expect(normalizeCustomHost('alice.banksia.io')).toBe('')
    expect(normalizeCustomHost('banksia.io')).toBe('')
    expect(normalizeCustomHost('127.0.0.1')).toBe('')
    expect(normalizeCustomHost('localhost')).toBe('')
    expect(normalizeCustomHost('*.example.com')).toBe('')
    expect(normalizeCustomHost('foo.local')).toBe('')
    expect(normalizeCustomHost('hive.ausbit.dev')).toBe('')
  })
})

describe('custom domain lifecycle', () => {
  const due = Date.parse('2026-11-01T00:00:00Z')

  it('is active until the due time, then grace, degraded, suspended and released', () => {
    expect(customDomainLifecycle({ paidThrough: new Date(due).toISOString() }, due - 1000).status).toBe('active')
    expect(customDomainLifecycle({ paidThrough: new Date(due).toISOString() }, due + 1000).status).toBe('grace')
    expect(customDomainLifecycle({ paidThrough: new Date(due).toISOString() }, due + 25 * 60 * 60 * 1000).status).toBe('degraded')
    expect(customDomainLifecycle({ paidThrough: new Date(due).toISOString() }, due + 7 * 24 * 60 * 60 * 1000 + 1000).status).toBe('suspended')
    expect(customDomainLifecycle({ paidThrough: new Date(due).toISOString() }, due + 38 * 24 * 60 * 60 * 1000).status).toBe('released')
  })

  it('treats a missing payment as pending and an explicit release as released', () => {
    expect(customDomainLifecycle({}, due).status).toBe('pending')
    expect(customDomainLifecycle({ paidThrough: new Date(due + 1000).toISOString(), releasedAt: due }, due).status).toBe('released')
  })

  it('allows TLS for active, degraded and retained suspended domains but not pending', () => {
    expect(customDomainAccess('active')).toMatchObject({ serveBlog: true, tls: true })
    expect(customDomainAccess('degraded')).toMatchObject({ serveBlog: true, tls: true, banner: true })
    expect(customDomainAccess('suspended')).toMatchObject({ serveBlog: false, tls: true })
    expect(customDomainAccess('pending').tls).toBe(false)
    expect(customDomainAccess('released').tls).toBe(false)
  })
})

describe('custom domain renewal projection', () => {
  const due = Date.parse('2026-12-30T00:00:00Z')
  const hour = 60 * 60 * 1000

  it('keeps the remaining days when a renewal is paid early', () => {
    const now = due - 27 * 24 * hour
    expect(projectCustomDomainPaidThrough(
      { paidThrough: new Date(due).toISOString() },
      { recurrenceHours: 730, now }
    )).toBe(due + 730 * hour)
  })

  it('starts from now once the paid period has ended', () => {
    const now = due + 48 * hour
    expect(projectCustomDomainPaidThrough(
      { paidThrough: new Date(due).toISOString() },
      { recurrenceHours: 730, now }
    )).toBe(now + 730 * hour)
  })

  it('returns null when the claim or recurrence is invalid', () => {
    expect(projectCustomDomainPaidThrough({}, { recurrenceHours: 730, now: due })).toBeNull()
    expect(projectCustomDomainPaidThrough(
      { paidThrough: new Date(due).toISOString() },
      { recurrenceHours: 0, now: due }
    )).toBeNull()
  })
})

describe('custom domain product', () => {
  it('reads price, recurrence and execution count from the product post', () => {
    const product = parseCustomDomainProduct(productPost())
    expect(product).toMatchObject({
      author: SELLER,
      permlink: 'custom-domain',
      product: SELLER + '/custom-domain',
      price: 5,
      priceLabel: '5.000 HBD',
      recurrenceHours: 730,
      executions: 24,
      status: 1
    })
    expect(customDomainPaymentSummary(product)).toMatchObject({
      totalPayments: 24,
      scheduledPayments: 23,
      firstPaymentNow: true
    })
  })

  it('caps monthly executions at Hive 730-day limit', () => {
    expect(maxCustomDomainExecutions(730)).toBe(24)
    expect(maxCustomDomainExecutions(24)).toBe(120)
    const product = parseCustomDomainProduct(productPost({ executions: 120 }))
    expect(product.executions).toBe(24)
  })

  it('rejects products without the Banksia extension', () => {
    const post = productPost()
    const metadata = JSON.parse(post.json_metadata)
    delete metadata.banksia_custom_domain
    expect(parseCustomDomainProduct({ ...post, json_metadata: JSON.stringify(metadata) })).toBeNull()
  })

  it('builds a publishable product operation', () => {
    const operation = buildCustomDomainProductOperation({ price: '7.000 HBD', status: 2 })
    expect(operation[0]).toBe('comment')
    expect(operation[1].author).toBe(SELLER)
    expect(operation[1].title).toBe('Custom domains for your Banksia blog')
    expect(operation[1].body.length).toBeLessThanOrEqual(4000)
    expect(operation[1].body).toContain('Launch status')
    expect(operation[1].body).toContain('banksia-verify=<your-hive-account>')
    expect(operation[1].body).toContain('ops@banksia.io')
    expect(operation[1].json_metadata).toContain('"price":7')
    expect(operation[1].json_metadata).toContain('"banksia_custom_domain"')
    expect(JSON.parse(operation[1].json_metadata).image).toHaveLength(1)

    const inactive = buildCustomDomainProductOperation({ status: 2 })
    expect(JSON.parse(inactive[1].json_metadata).status).toBe(2)

    const active = buildCustomDomainProductOperation({ status: 1 })
    expect(active[1].body).toContain('Open for new custom domains')
    expect(active[1].body).not.toContain('Launch status')
  })
})

describe('custom domain payment memo and operations', () => {
  it('round-trips the host and blog in a namespaced memo', () => {
    const memo = buildCustomDomainMemo({
      product: SELLER + '/custom-domain',
      blog: 'alice',
      host: HOST
    })
    expect(JSON.parse(memo)).toEqual({
      product: SELLER + '/custom-domain',
      quantity: 1,
      banksia: {
        v: 1,
        kind: 'custom_domain',
        plan: 'domain',
        blog: 'alice',
        host: HOST
      }
    })
    expect(parseCustomDomainMemo(memo)).toMatchObject({ blog: 'alice', host: HOST })
  })

  it('builds an immediate first month and a 23-execution renewal plan', () => {
    const operations = buildCustomDomainPaymentOperations({
      product: productPost(),
      buyer: 'alice',
      blog: 'alice',
      host: HOST
    })
    expect(operations).toHaveLength(2)
    const [[firstName, first], [renewName, renew]] = operations
    expect(firstName).toBe('transfer')
    expect(first).toMatchObject({
      from: 'alice',
      to: SELLER,
      amount: '5.000 HBD'
    })
    expect(renewName).toBe('recurrent_transfer')
    expect(renew).toMatchObject({
      from: 'alice',
      to: SELLER,
      amount: '5.000 HBD',
      recurrence: 730,
      executions: 23
    })
    expect(parseCustomDomainMemo(first.memo)).toMatchObject({ host: HOST, blog: 'alice' })
    expect(parseCustomDomainMemo(renew.memo)).toMatchObject({ host: HOST, blog: 'alice' })
  })

  it('builds a publishable annual product operation and one-time payment', () => {
    const operation = buildCustomDomainProductOperation({
      status: 1,
      price: '30.000 HBD',
      recurrenceHours: 8760,
      executions: 1,
      plan: 'annual',
      oneTime: true,
      permlink: 'custom-domain-annual'
    })
    expect(operation[1].title).toBe('Custom domains — annual plan')
    expect(operation[1].body.length).toBeLessThanOrEqual(4000)
    expect(operation[1].body).toContain('prepaid annual plan')
    const metadata = JSON.parse(operation[1].json_metadata)
    expect(metadata.subscription).toBe(0)
    expect(metadata.banksia_custom_domain).toMatchObject({
      one_time: true,
      period_hours: 8760,
      recurrence: 8760,
      executions: 1
    })

    const post = {
      author: SELLER,
      permlink: 'custom-domain-annual',
      title: operation[1].title,
      json_metadata: operation[1].json_metadata
    }
    const plan = parseCustomDomainProduct(post)
    expect(plan).toMatchObject({ oneTime: true, priceLabel: '30.000 HBD', recurrenceHours: 8760 })
    const operations = buildCustomDomainPaymentOperations({
      product: plan,
      buyer: 'alice',
      blog: 'alice',
      host: HOST
    })
    expect(operations).toHaveLength(1)
    expect(operations[0][0]).toBe('transfer')
    expect(operations[0][1].amount).toBe('30.000 HBD')
    expect(parseCustomDomainMemo(operations[0][1].memo)).toMatchObject({ plan: 'annual', host: HOST })
    expect(customDomainPaymentSummary(plan)).toMatchObject({
      oneTime: true,
      totalPayments: 1,
      scheduledPayments: 0,
      periodLabel: 'year'
    })
  })

  it('detects an open recurring plan and builds manual/recurring operations', () => {
    const monthly = parseCustomDomainProduct(productPost())
    const memo = buildCustomDomainMemo({ product: monthly.product, blog: 'alice', host: HOST })
    const recurring = customDomainRecurringPlan([{
      from: 'alice',
      to: SELLER,
      amount: '3.000 HBD',
      memo,
      recurrence: 730,
      remaining_executions: 23,
      trigger_date: '2026-12-01T00:00:00',
      pair_id: 7
    }], { seller: SELLER, account: 'alice', host: HOST })
    expect(recurring).toMatchObject({
      amount: '3.000 HBD',
      recurrenceHours: 730,
      remainingExecutions: 23,
      nextExecution: '2026-12-01T00:00:00',
      plan: 'domain'
    })

    const manual = buildCustomDomainManualPayment({
      product: monthly,
      buyer: 'alice',
      blog: 'alice',
      host: HOST
    })
    expect(manual[0]).toBe('transfer')
    expect(manual[1].amount).toBe('5.000 HBD')

    const plan = buildCustomDomainRecurringOperation({
      product: monthly,
      buyer: 'alice',
      blog: 'alice',
      host: HOST
    })
    expect(plan[0]).toBe('recurrent_transfer')
    expect(plan[1].executions).toBe(23)

    const annual = parseCustomDomainProduct({
      author: SELLER,
      permlink: 'custom-domain-annual',
      title: 'Annual',
      json_metadata: JSON.stringify({
        ...buildCustomDomainProductMetadata({ oneTime: true, price: '30.000 HBD', recurrenceHours: 8760 }),
        app: 'banksia.io'
      })
    })
    expect(buildCustomDomainRecurringOperation({
      product: annual,
      buyer: 'alice',
      blog: 'alice',
      host: HOST
    })).toBeNull()
  })

  it('requires the payer to be the blog account', () => {
    expect(buildCustomDomainPaymentOperations({
      product: productPost(),
      buyer: 'bob',
      blog: 'alice',
      host: HOST
    })).toEqual([])
  })

  it('formats exact HBD labels only', () => {
    expect(formatHbdAmount(5)).toBe('5.000 HBD')
    expect(formatHbdAmount('5.000 HBD')).toBe('5.000 HBD')
    expect(formatHbdAmount('5.0001 HBD')).toBe('')
    expect(formatHbdAmount('5.000 HIVE')).toBe('')
  })
})

describe('custom domain DNS instructions', () => {
  it('accepts the CNAME target or a matching A/AAAA ingress address', () => {
    expect(customDomainDnsMatches(
      { cname: ['domains.banksia.io.'] },
      { cnameTarget: 'domains.banksia.io', ingressIpv4: ['203.0.113.10'] }
    )).toMatchObject({ ok: true, cnameOk: true })
    expect(customDomainDnsMatches(
      { ipv4: ['203.0.113.10'] },
      { cnameTarget: 'domains.banksia.io', ingressIpv4: ['203.0.113.10'] }
    )).toMatchObject({ ok: true, ipv4Ok: true })
    expect(customDomainDnsMatches(
      { ipv4: ['198.51.100.4'] },
      { cnameTarget: 'domains.banksia.io', ingressIpv4: ['203.0.113.10'] }
    ).ok).toBe(false)
  })

  it('requires the account TXT proof in addition to the routing record', () => {
    const options = { account: 'alice', cnameTarget: 'domains.banksia.io' }
    expect(customDomainDnsMatches(
      { cname: ['domains.banksia.io'], txt: ['banksia-verify=alice'] },
      options
    )).toMatchObject({ ok: true, txtOk: true, routeOk: true })
    expect(customDomainDnsMatches(
      { cname: ['domains.banksia.io'], txt: ['banksia-verify=bob'] },
      options
    )).toMatchObject({ ok: false, txtOk: false, routeOk: true })
    expect(customDomainDnsMatches(
      { txt: ['banksia-verify=alice'] },
      options
    )).toMatchObject({ ok: false, routeOk: false })
  })

  it('shows the routing records and the account TXT proof', () => {
    const instructions = customDomainDnsInstructions(HOST, {
      account: 'alice',
      cnameTarget: 'domains.banksia.io',
      ingressIpv4: ['203.0.113.10'],
      ingressIpv6: ['2001:db8::10']
    })
    expect(instructions.cname.value).toBe('domains.banksia.io')
    expect(instructions.addresses.map(record => record.type)).toEqual(['A', 'AAAA'])
    expect(instructions.txt).toEqual({
      type: 'TXT',
      name: '_banksia.blog.alice.example',
      value: 'banksia-verify=alice'
    })
  })
})
