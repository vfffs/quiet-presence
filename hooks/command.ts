import type { Activity, Link, Place, Settings, View } from '../types'
import { isAppId } from './settings'

export const HINT = 'on | off | name | repo | doing | time | art | say <line> | id <number> | forget'

export type Change = {
  text: string
  edit?: (settings: Settings) => Settings
  /** Puts the result on the profile at once, not at the next turn. */
  andShow?: true
}

const WORDS = {
  doing: 'What Claude is doing',
  time: 'Elapsed time',
  art: 'Status pictures',
  name: 'This project’s name',
  repo: 'The repository button',
} as const

export type Switch = keyof typeof WORDS

export function isSwitchOn(settings: Settings, place: Place, name: Switch): boolean {
  if (name === 'doing') return settings.showDoing
  if (name === 'time') return settings.showTime
  if (name === 'art') return settings.useArt

  return settings.shared[place.root]?.[name] === true
}

/** Turns one switch. A project's name and repository are switched for that project alone. */
export function turn(name: Switch, isOn: boolean, place: Place) {
  return (settings: Settings): Settings => {
    if (name === 'doing') return { ...settings, showDoing: isOn }
    if (name === 'time') return { ...settings, showTime: isOn }
    if (name === 'art') return { ...settings, useArt: isOn }

    const choice = { ...settings.shared[place.root], [name]: isOn }
    return { ...settings, shared: { ...settings.shared, [place.root]: choice } }
  }
}

/** Reads what was typed after /presence, or undefined to answer with the state. */
export function changeFrom(args: string, { settings, place }: View): Change | undefined {
  const [word = '', ...others] = args.trim().split(/\s+/)
  const rest = others.join(' ')

  if (word === 'on') {
    return settings.appId
      ? { text: 'Showing on Discord again.', edit: s => ({ ...s, isPaused: false }), andShow: true }
      : { text: 'Add your Application ID first: /presence id <number>' }
  }
  if (word === 'off') {
    return { text: 'Paused. Nothing is sent.', edit: s => ({ ...s, isPaused: true }) }
  }
  if (word === 'id') {
    return isAppId(rest)
      ? { text: 'Application ID saved.', edit: s => ({ ...s, appId: rest, isPaused: false }), andShow: true }
      : { text: 'An Application ID is 17 to 20 digits.' }
  }
  if (word === 'say') {
    return { text: rest ? `Your line: ${rest}` : 'Your line is gone.', edit: s => ({ ...s, line: rest }) }
  }
  if (Object.hasOwn(WORDS, word)) {
    const name = word as Switch
    if (name === 'repo' && !place.repo) return { text: 'This project has no GitHub repository to show.' }
    const isOn = rest === 'on' || (rest !== 'off' && !isSwitchOn(settings, place, name))
    return { text: `${WORDS[name]}: ${isOn ? 'shown' : 'hidden'}.`, edit: turn(name, isOn, place) }
  }

  return undefined
}

const STATES: Record<Link, [title: string, detail: string]> = {
  off: ['Ready', 'Appears when Claude starts working.'],
  connecting: ['Connecting to Discord', 'This takes a few seconds.'],
  live: ['On your Discord profile', 'Leaves 10 minutes after Claude’s last turn.'],
  elsewhere: ['Another session is showing', 'This one takes over at its next turn.'],
  'no-discord': ['Discord isn’t open', 'Appears once you open the Discord app.'],
  'bad-id': ['Discord doesn’t know that application', 'Check the Application ID, then save it again.'],
  'no-node': ['Needs Node.js 22.13 or newer', 'Install it from nodejs.org, then try again.'],
  rejected: ['Discord refused the last update', ''],
  failed: ['The connection keeps stopping', 'Restart Discord, then try again.'],
}

/** The state in words, for the pane's header and for a surface with no panes. */
export function stateOf({ settings, link, reason }: View): { title: string; detail: string } {
  if (!settings.appId) return { title: 'Not set up', detail: 'Nothing is sent until you add an Application ID.' }
  if (settings.isPaused) return { title: 'Paused', detail: 'Nothing is sent.' }
  const [title, detail] = STATES[link]

  return { title, detail: detail || reason }
}

export function elapsed(activity: Activity, now: number): string {
  const minutes = Math.floor((now - (activity.timestamps?.start ?? now)) / 60_000)
  if (minutes < 1) return 'just started'
  const hours = Math.floor(minutes / 60)

  return hours ? `${hours} h ${minutes % 60} min elapsed` : `${minutes} min elapsed`
}

export function summary(now: View, time: number): string {
  const { title, detail } = stateOf(now)
  const { details, state, timestamps, buttons } = now.activity
  const shown = [details, state, timestamps && elapsed(now.activity, time), buttons?.[0]?.url]

  const lead = now.link === 'live' ? 'Showing' : 'Would show'

  return [`${title}. ${detail}`, `${lead}: ${shown.filter(Boolean).join(' · ')}`, `/presence ${HINT}`].join('\n')
}
