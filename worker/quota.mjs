// Fetches NanoGPT's subscription usage and balance and turns them into what Orca shows.
// Pure apart from `fetchQuota`, so test/quota.test.mjs runs it without Orca.

export const USAGE_URL = 'https://nano-gpt.com/api/subscription/v1/usage'
export const BALANCE_URL = 'https://nano-gpt.com/api/check-balance'

/** 7950979 -> "795 万", 60000000 -> "6000 万", 250000000 -> "2.5 亿" */
export function formatTokens(n) {
  if (!Number.isFinite(n)) return '?'
  if (n >= 1e8) return `${Number((n / 1e8).toFixed(1))} 亿`
  if (n >= 1e4) return `${Math.round(n / 1e4)} 万`
  return String(Math.round(n))
}

/** Epoch ms or ISO string -> "12-14 08:00" in this computer's time zone. */
export function formatTime(value) {
  if (value === null || value === undefined) return null
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return null
  const p = (x) => String(x).padStart(2, '0')
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

function formatDate(value) {
  const t = formatTime(value)
  if (!t) return null
  return `${new Date(value).getFullYear()}-${t.slice(0, 5)}`
}

function tokenWindow(label, w, limit) {
  if (!w || typeof w !== 'object' || !Number.isFinite(w.used)) return null
  const total = Number.isFinite(limit) ? limit : w.used + (w.remaining ?? 0)
  const percent = Number.isFinite(w.percentUsed) ? w.percentUsed * 100 : total > 0 ? (w.used / total) * 100 : 0
  return { label, used: w.used, total, percent, resetAt: formatTime(w.resetAt) }
}

function toneFor(percent) {
  if (percent >= 95) return 'danger'
  if (percent >= 80) return 'warning'
  return 'success'
}

/**
 * usage: the /api/subscription/v1/usage answer; balance: the /api/check-balance answer or null.
 * Returns { status, text, tone, tooltip, details[] } for the status bar and panel.
 */
export function summarize(usage, balance, now = Date.now()) {
  const details = []
  const limits = usage?.limits ?? {}
  const windows = [
    tokenWindow('今日输入', usage?.dailyInputTokens, limits.dailyInputTokens),
    tokenWindow('本周输入', usage?.weeklyInputTokens, limits.weeklyInputTokens)
  ].filter(Boolean)
  const active = usage?.active === true

  for (const w of windows) {
    details.push({
      label: w.label,
      value: `${formatTokens(w.used)} / ${formatTokens(w.total)} token（${Math.round(w.percent)}%）${w.resetAt ? `，${w.resetAt} 重置` : ''}`,
      tone: toneFor(w.percent),
      percent: w.percent
    })
  }
  const img = usage?.dailyImages
  if (img && Number.isFinite(img.used)) {
    const total = Number.isFinite(limits.dailyImages) ? limits.dailyImages : img.used + (img.remaining ?? 0)
    details.push({ label: '今日图片', value: `${img.used} / ${total}${formatTime(img.resetAt) ? `，${formatTime(img.resetAt)} 重置` : ''}` })
  }
  if (balance && balance.usd_balance !== undefined) {
    details.push({ label: '预付余额', value: `$${Number(balance.usd_balance).toFixed(2)}` })
  }
  const end = usage?.cancelAt ?? usage?.period?.currentPeriodEnd
  if (active && end) {
    const renew = usage?.cancelAtPeriodEnd ? '到期，已取消续费' : '续费'
    details.push({
      label: '订阅',
      value: `${formatDate(end)} ${renew}`,
      tone: usage?.cancelAtPeriodEnd ? 'warning' : undefined
    })
  }

  if (!active) {
    return {
      status: 'inactive',
      text: 'NanoGPT 无订阅',
      tone: 'warning',
      tooltip: ['NanoGPT：没有生效的订阅', ...details.map((d) => `${d.label}：${d.value}`)].join('\n'),
      details,
      updatedAt: formatTime(now)
    }
  }
  const worst = windows.reduce((a, b) => (b.percent > (a?.percent ?? -1) ? b : a), null)
  const percent = worst ? Math.round(worst.percent) : null
  return {
    status: 'ok',
    text: percent === null ? 'NanoGPT ✓' : `NanoGPT ${percent}%`,
    tone: worst ? toneFor(worst.percent) : 'neutral',
    tooltip: [
      `NanoGPT 额度（${formatTime(now)} 更新，点击刷新）`,
      ...details.map((d) => `${d.label}：${d.value}`)
    ].join('\n'),
    details,
    updatedAt: formatTime(now)
  }
}

export function failure(kind, message, now = Date.now()) {
  const text = { 'no-key': 'NanoGPT 未设置', auth: 'NanoGPT key 无效', keyring: 'NanoGPT 无钥匙串' }[kind] ?? 'NanoGPT ⚠'
  return {
    status: kind,
    text,
    tone: kind === 'no-key' ? 'neutral' : 'warning',
    tooltip: `NanoGPT 额度：${message}`,
    details: [],
    error: message,
    updatedAt: formatTime(now)
  }
}

/** Throws { kind, message } on failure. Never puts the key in an error. */
export async function fetchQuota(apiKey, { fetchImpl = fetch, signal } = {}) {
  const headers = { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' }
  const timeout = AbortSignal.timeout(20000)
  const sig = signal ? AbortSignal.any([signal, timeout]) : timeout
  let res
  try {
    res = await fetchImpl(USAGE_URL, { headers, signal: sig })
  } catch (e) {
    throw { kind: 'network', message: `连不上 nano-gpt.com（${e?.name === 'TimeoutError' ? '超时' : '网络错误'}）` }
  }
  if (res.status === 401 || res.status === 403) throw { kind: 'auth', message: 'API key 被拒绝，请在面板里重新填写' }
  if (!res.ok) throw { kind: 'server', message: `额度接口返回 HTTP ${res.status}` }
  let usage
  try {
    usage = await res.json()
  } catch {
    throw { kind: 'server', message: '额度接口返回的不是 JSON' }
  }
  let balance = null
  try {
    const b = await fetchImpl(BALANCE_URL, { method: 'POST', headers, signal: sig })
    if (b.ok) balance = await b.json()
  } catch {
    // Balance is extra; the quota still shows without it.
  }
  return { usage, balance }
}
