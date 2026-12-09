// The panel ↔ worker contract: src/panel.tsx and worker/main.mjs both follow it.
export {}

export type Detail = { label: string; value: string; tone?: 'success' | 'warning' | 'danger'; percent?: number }
export type Snapshot = {
  status: 'ok' | 'inactive' | 'no-key' | 'auth' | 'keyring' | 'network' | 'server'
  text: string
  tone: 'neutral' | 'success' | 'warning' | 'danger'
  tooltip: string
  details: Detail[]
  error?: string
  updatedAt: string | null
}

declare module 'orca' {
  // oxlint-disable-next-line typescript/consistent-type-definitions -- declaration merging needs an interface
  interface PluginRequests {
    'quota.get': { input: Record<string, never>; output: Snapshot }
    'quota.refresh': { input: Record<string, never>; output: Snapshot }
    'quota.setKey': { input: { key: string }; output: Snapshot }
    'quota.clearKey': { input: Record<string, never>; output: Snapshot }
  }
  // oxlint-disable-next-line typescript/consistent-type-definitions -- declaration merging needs an interface
  interface PluginPanelEvents {
    'quota.updated': Snapshot
  }
}
