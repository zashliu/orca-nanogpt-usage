// No build step: Orca strips the types and compiles the JSX when it loads.
import {
  atom,
  Button,
  Callout,
  Input,
  KeyValue,
  plugin,
  Progress,
  read,
  Row,
  set,
  Stack,
  Text,
  type PanelContext
} from 'orca'
import type { Snapshot } from './protocol'

const snapshot = atom<Snapshot | null>(null)
const draft = atom('')
const busy = atom(false)
const editingKey = atom(false)

async function run(name: 'quota.refresh' | 'quota.clearKey' | 'quota.get'): Promise<void> {
  set(busy, true)
  try {
    set(snapshot, await plugin.request(name, {}))
  } finally {
    set(busy, false)
  }
}

async function saveKey(): Promise<void> {
  const key = read(draft).trim()
  if (!key) return
  set(busy, true)
  try {
    set(snapshot, await plugin.request('quota.setKey', { key }))
    set(draft, '')
    set(editingKey, false)
  } finally {
    set(busy, false)
  }
}

export function setup(ctx: PanelContext): void {
  ctx.subscriptions.push(plugin.on('quota.updated', (s) => set(snapshot, s)))
  void run('quota.get').catch(() => undefined)
}

export default function Panel() {
  const s = read(snapshot)
  const needsKey = !s || s.status === 'no-key' || s.status === 'auth' || read(editingKey)
  const bars = (s?.details ?? []).filter((d) => typeof d.percent === 'number')
  return (
    <Stack gap="md">
      {s?.error ? (
        <Callout tone={s.status === 'no-key' ? 'neutral' : 'warning'} title={s.text}>
          {s.error}
        </Callout>
      ) : null}
      {bars.map((d) => (
        <Progress key={d.label} label={`${d.label} ${Math.round(d.percent ?? 0)}%`} value={Math.min(100, d.percent ?? 0)} />
      ))}
      {s && s.details.length > 0 ? (
        <KeyValue label="NanoGPT 额度" items={s.details.map((d) => ({ label: d.label, value: d.value, tone: d.tone }))} />
      ) : null}
      {s?.updatedAt ? (
        <Text muted size="xs">
          {s.updatedAt} 更新
        </Text>
      ) : null}
      {needsKey ? (
        <Stack gap="xs">
          <Input
            label="NanoGPT API key"
            type="password"
            placeholder="粘贴 API key，回车保存"
            value={read(draft)}
            onChange={(v) => set(draft, v)}
            onSubmit={() => void saveKey()}
          />
          <Text muted size="xs">
            只存在这台电脑的系统钥匙串里，不上传到别处。
          </Text>
          <Row gap="xs">
            <Button variant="solid" icon="check" disabled={read(busy) || !read(draft).trim()} onPress={() => void saveKey()}>
              保存
            </Button>
            {read(editingKey) ? (
              <Button variant="ghost" onPress={() => set(editingKey, false)}>
                取消
              </Button>
            ) : null}
          </Row>
        </Stack>
      ) : (
        <Row gap="xs">
          <Button variant="outline" icon="refresh" disabled={read(busy)} onPress={() => void run('quota.refresh')}>
            刷新
          </Button>
          <Button variant="ghost" icon="edit" onPress={() => set(editingKey, true)}>
            换 key
          </Button>
          <Button variant="ghost" tone="danger" icon="delete" onPress={() => void run('quota.clearKey')}>
            删除 key
          </Button>
        </Row>
      )}
    </Stack>
  )
}
