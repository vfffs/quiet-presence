import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Place, View } from '../types'
import { PRIVATE } from './settings'

export const NOWHERE: Place = { root: '', name: '', repo: '' }

// Change the tag when a field changes: it declines what an earlier version kept.
const view = atom(
  { plugin: 'quiet-presence', key: 'view' } as const,
  {
    settings: PRIVATE,
    place: NOWHERE,
    link: 'off',
    reason: '',
    appName: '',
    activity: {},
    isChangingId: false,
  },
  { shape: 'view-1' },
)

/** What the pane draws from. Read while drawing, it draws again on a change. */
export function readView($: EngineInterface) {
  return read($, view)
}

export function changeView($: EngineInterface, change: Partial<View>) {
  return update($, view, now => ({ ...now, ...change }))
}
