// Polls NanoGPT on this computer and keeps the status bar item and the panel current.
// The API key lives in Orca's per-plugin secrets (the OS keyring); it is never logged or posted.
import { failure, fetchQuota, summarize } from './quota.mjs'

const KEY = 'apiKey'
let timer = null

/** @type {import('orca/worker').Activate} */
export default async function activate(orca) {
  let snapshot = failure('no-key', '在右侧「NanoGPT 额度」面板填入 API key')
  let running = null

  const call = (method, params) => orca.host.call(method, params)

  async function show(next) {
    snapshot = next
    try {
      await call('statusBar.update', {
        id: 'quota',
        text: next.text,
        icon: 'gauge',
        tone: next.tone,
        tooltip: next.tooltip
      })
    } catch (e) {
      orca.log(`statusBar.update failed: ${e?.code ?? e?.message ?? e}`)
    }
    try {
      orca.panels.post('quota.updated', snapshot)
    } catch {
      // No panel open.
    }
  }

  async function keyringReady() {
    try {
      const { status } = await call('secrets.protection', {})
      return status === 'os-keyring'
    } catch {
      return true // Older host without the method: let secrets.get decide.
    }
  }

  async function refresh() {
    if (running) return running
    running = (async () => {
      if (!(await keyringReady())) {
        await show(failure('keyring', '这台电脑没有可用的系统钥匙串，Orca 不能安全保存 API key'))
        return
      }
      const { value } = await call('secrets.get', { key: KEY })
      if (!value) {
        await show(failure('no-key', '在右侧「NanoGPT 额度」面板填入 API key'))
        return
      }
      try {
        const { usage, balance } = await fetchQuota(value)
        await show(summarize(usage, balance))
      } catch (e) {
        await show(failure(e?.kind ?? 'network', e?.message ?? '查询失败'))
      }
    })().finally(() => {
      running = null
    })
    return running
  }

  async function schedule() {
    if (timer) clearTimeout(timer)
    let minutes = 10
    try {
      const { settings } = await call('settings.get', {})
      const m = Number(settings?.refreshMinutes)
      if (Number.isFinite(m) && m >= 2) minutes = Math.min(m, 120)
    } catch {
      // Keep the default.
    }
    timer = setTimeout(() => {
      refresh()
        .catch((e) => orca.log(`refresh failed: ${e?.code ?? e?.message ?? e}`))
        .finally(() => schedule().catch(() => undefined))
    }, minutes * 60 * 1000)
  }

  orca.commands.register('refresh', async () => {
    await refresh()
    return snapshot.text
  })
  orca.panels.handle('quota.get', async () => snapshot)
  orca.panels.handle('quota.refresh', async () => {
    await refresh()
    return snapshot
  })
  orca.panels.handle('quota.setKey', async ({ key }) => {
    const trimmed = String(key ?? '').trim()
    if (!trimmed) return snapshot
    await call('secrets.set', { key: KEY, value: trimmed })
    await refresh()
    return snapshot
  })
  orca.panels.handle('quota.clearKey', async () => {
    await call('secrets.delete', { key: KEY })
    await refresh()
    return snapshot
  })

  await refresh().catch((e) => orca.log(`first refresh failed: ${e?.code ?? e?.message ?? e}`))
  await schedule().catch(() => undefined)
}

export function deactivate() {
  if (timer) clearTimeout(timer)
}
