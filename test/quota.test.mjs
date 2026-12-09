import assert from 'node:assert/strict'
import test from 'node:test'
import { failure, fetchQuota, formatTokens, summarize } from '../worker/quota.mjs'

// Shape of a /api/subscription/v1/usage answer, with made-up values.
const usage = {
  active: true,
  state: 'active',
  cancelAt: '2030-03-15T12:00:00.000Z',
  cancelAtPeriodEnd: true,
  limits: { weeklyInputTokens: 60000000, dailyInputTokens: null, dailyImages: 100 },
  period: { currentPeriodEnd: '2030-03-15T12:00:00.000Z' },
  dailyImages: { used: 3, remaining: 97, percentUsed: 0.03, resetAt: 1900000000000 },
  dailyInputTokens: null,
  weeklyInputTokens: { used: 12345678, remaining: 47654322, percentUsed: 0.2057613, resetAt: 1900400000000 }
}

test('formats token counts in 万 and 亿', () => {
  assert.equal(formatTokens(4567890), '457 万')
  assert.equal(formatTokens(60000000), '6000 万')
  assert.equal(formatTokens(250000000), '2.5 亿')
  assert.equal(formatTokens(900), '900')
})

test('status bar shows the weekly percentage and the details', () => {
  const s = summarize(usage, { usd_balance: '0.00000000' })
  assert.equal(s.status, 'ok')
  assert.equal(s.text, 'NanoGPT 21%')
  assert.equal(s.tone, 'success')
  const labels = s.details.map((d) => d.label)
  assert.deepEqual(labels, ['本周输入', '今日图片', '预付余额', '订阅'])
  assert.match(s.details[0].value, /^1235 万 \/ 6000 万 token（21%），\d\d-\d\d \d\d:\d\d 重置$/)
  assert.equal(s.details[2].value, '$0.00')
  assert.match(s.details[3].value, /^2030-03-15 到期，已取消续费$/)
  assert.match(s.tooltip, /本周输入：1235 万/)
})

test('the fuller window decides the percentage and tone', () => {
  const s = summarize({
    ...usage,
    limits: { ...usage.limits, dailyInputTokens: 10000000 },
    dailyInputTokens: { used: 9600000, remaining: 400000, percentUsed: 0.96, resetAt: 1900000000000 }
  }, null)
  assert.equal(s.text, 'NanoGPT 96%')
  assert.equal(s.tone, 'danger')
})

test('an ended subscription says so', () => {
  const s = summarize({ ...usage, active: false, state: 'canceled' }, null)
  assert.equal(s.status, 'inactive')
  assert.equal(s.text, 'NanoGPT 无订阅')
})

test('failures map to short status bar text', () => {
  assert.equal(failure('no-key', 'x').text, 'NanoGPT 未设置')
  assert.equal(failure('auth', 'x').text, 'NanoGPT key 无效')
  assert.equal(failure('network', 'x').tone, 'warning')
})

const reply = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body })

test('fetchQuota sends the key as a bearer token and reads the balance', async () => {
  const calls = []
  const fetchImpl = async (url, init) => {
    calls.push({ url, method: init.method ?? 'GET', auth: init.headers.Authorization })
    return url.endsWith('/usage') ? reply(200, usage) : reply(200, { usd_balance: '1.5' })
  }
  const { usage: u, balance } = await fetchQuota('k-test', { fetchImpl })
  assert.equal(u.active, true)
  assert.equal(balance.usd_balance, '1.5')
  assert.deepEqual(calls.map((c) => c.method), ['GET', 'POST'])
  assert.ok(calls.every((c) => c.auth === 'Bearer k-test'))
})

test('a rejected key is an auth failure that never echoes the key', async () => {
  const fetchImpl = async () => reply(401, {})
  await assert.rejects(fetchQuota('k-secret', { fetchImpl }), (e) => {
    assert.equal(e.kind, 'auth')
    assert.ok(!JSON.stringify(e).includes('k-secret'))
    return true
  })
})

test('a balance failure still returns the quota', async () => {
  const fetchImpl = async (url) => {
    if (url.endsWith('/usage')) return reply(200, usage)
    throw new Error('boom')
  }
  const { balance } = await fetchQuota('k', { fetchImpl })
  assert.equal(balance, null)
})

test('network errors become a network failure', async () => {
  const fetchImpl = async () => {
    throw new TypeError('fetch failed')
  }
  await assert.rejects(fetchQuota('k', { fetchImpl }), (e) => e.kind === 'network')
})
