import type { Settings, Shared } from '../types'

export const PRIVATE: Settings = {
  appId: '',
  isPaused: false,
  showDoing: true,
  showTime: true,
  useArt: false,
  line: '',
  shared: {},
}

export const isAppId = (text: string) => /^\d{17,20}$/.test(text)

/** Reads stored settings. Anything missing or odd falls back to the private choice. */
export function readSettings(stored: unknown): Settings {
  const from = (stored ?? {}) as Partial<Record<keyof Settings, unknown>>
  const shared: Record<string, Shared> = {}
  if (from.shared && typeof from.shared === 'object') {
    for (const [root, choice] of Object.entries(from.shared as Record<string, Shared | null>)) {
      shared[root] = { name: choice?.name === true, repo: choice?.repo === true }
    }
  }

  return {
    appId: typeof from.appId === 'string' && isAppId(from.appId) ? from.appId : '',
    isPaused: from.isPaused === true,
    showDoing: from.showDoing !== false,
    showTime: from.showTime !== false,
    useArt: from.useArt === true,
    line: typeof from.line === 'string' ? from.line : '',
    shared,
  }
}

export const isOn = (settings: Settings) => settings.appId !== '' && !settings.isPaused
