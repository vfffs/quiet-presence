import type { Child, EngineInterface, SessionState, Timer } from 'claude-code'

import { shape } from '../bridge/shape.mjs'
import type { Settings, View } from '../types'
import { moodOf, placeOf, wantedFor } from './activity'
import type { Mood } from './activity'
import { helperCommand } from './node'
import { isOn, PRIVATE, readSettings } from './settings'
import { changeView, NOWHERE } from './view'

/** How long the activity stays up after Claude's last turn. */
const REST_MS = 10 * 60_000
/** How long a finished tool's words stay up, so quick tools don't flicker. */
const LINGER_MS = 8_000
/** How often a session on the profile checks that it still should be. */
const LOOK_MS = 5_000
/** Joins a burst of changes into one. */
const NUDGE_MS = 300
const TRIES = 3

const NODE_ENV = { NODE_OPTIONS: '' } // so nothing set there reaches the helper

export type Presence = ReturnType<typeof createPresence>

/**
 * Decides what this session shows and keeps one helper process telling Discord.
 * Without an application id, or while paused, no process or timer runs.
 *
 * @param me names this session among the open ones, which share the store
 */
export function createPresence($: EngineInterface, me: string) {
  let settings = PRIVATE
  let place = NOWHERE
  let status: SessionState['status'] = 'idle'
  let work: Mood = 'thinking'
  let toolsRunning = 0
  let since = 0

  let isActive = false // something is on the profile, or is about to be
  let isShowing = false // this session, of all the open ones, is the one shown
  let child: Child | undefined
  let told = '' // the last line the helper was given
  let failures = 0
  let refusedId = ''

  let nudging: Timer | undefined
  let lingering: Timer | undefined
  let resting: Timer | undefined
  let looking: Timer | undefined

  // One job at a time, so a start, a stop and an update can never cross.
  let queue: Promise<unknown> = Promise.resolve()
  function inOrder(job: () => Promise<unknown>): Promise<unknown> {
    queue = queue.then(job).catch((error: unknown) => {
      $.ui.log(`quiet-presence: ${String(error)}`, { to: 'debug' })
    })
    return queue
  }

  const draw = (change: Partial<View>) => changeView($, change)

  const canShow = () => isOn(settings) && settings.appId !== refusedId && failures < TRIES

  const moodNow = (): Mood =>
    status === 'idle' ? 'resting' : status === 'waiting' ? 'waiting' : work

  /** The real thing while it is up; before that, an example of it. */
  async function preview() {
    const mood = isActive ? moodNow() : 'editing'
    return shape(wantedFor(settings, place, mood, since || (await $.clock.now())))
  }

  async function findPlace() {
    const repo = await $.session.repo()
    place = placeOf(repo?.root ?? (await $.session.root()), repo?.remote)
  }

  // --- The helper process -------------------------------------------------

  async function dial() {
    await draw({ link: 'connecting', reason: '' })
    const version = await $.process
      .run(['node', '--version'], { cwd: $.plugin.root, env: NODE_ENV, timeoutMs: 10_000 })
      .then(ran => ran.stdout.trim(), () => '')
    const argv = helperCommand(version, $.plugin.root, settings.appId)
    if (!argv) {
      failures = TRIES // looking again won't help until the person acts
      await draw({ link: 'no-node' })
      return
    }

    try {
      child = (await $.process.open({ argv, cwd: $.plugin.root, env: NODE_ENV })).token
      void listen(child)
    } catch {
      await failed()
    }
  }

  /** The next look tries again, a few times. */
  async function failed() {
    failures++
    if (!canShow()) await draw({ link: 'failed' })
  }

  async function listen(token: Child) {
    let held = ''
    try {
      for (;;) {
        const piece = await $.process.read({ token })
        if ('exit' in piece) break
        if (piece.stream !== 'stdout' || !('text' in piece)) continue
        const lines = (held + piece.text).split('\n')
        held = lines.pop() ?? ''
        for (const line of lines) await hear(line)
      }
    } catch {
      // The process is gone.
    }
    if (child !== token) return // it was told to go

    await hangUp() // it may still be running, if what it said made no sense
    await failed()
  }

  async function hear(line: string) {
    const said = JSON.parse(line) as { state: string; name?: string; reason?: string }
    if (said.state === 'connected') failures = 0
    else if (said.state === 'shown') await draw({ link: 'live', appName: said.name ?? '', reason: '' })
    else if (said.state === 'rejected') await draw({ link: 'rejected', reason: said.reason ?? '' })
    else if (said.state === 'no-discord') await draw({ link: 'no-discord' })
    else if (said.state === 'bad-id') {
      refusedId = settings.appId
      await draw({ link: 'bad-id' })
      void inOrder(rest)
    }
  }

  /** The helper clears the profile and ends once its input closes. */
  async function hangUp() {
    const token = child
    if (!token) return
    child = undefined
    told = ''
    await $.process.end({ token }).catch(() => {})
  }

  // --- What is on the profile ---------------------------------------------

  /** Makes the profile match what this session knows now. */
  async function sync() {
    if (!canShow()) return rest()
    if (!isShowing) return hangUp()
    if (!child) await dial()
    if (!child) return

    const wanted = wantedFor(settings, place, moodNow(), since)
    const line = `${JSON.stringify({ show: wanted })}\n`
    if (line === told) return
    await $.process.send({ token: child, text: line })
    told = line
    await draw({ activity: shape(wanted) })
  }

  function nudge() {
    if (!isActive || nudging) return
    nudging = $.clock.after(NUDGE_MS, () => {
      nudging = undefined
      void inOrder(sync)
    })
  }

  async function takeOver(holder: unknown) {
    isShowing = true
    if (holder !== me) await $.store.set('showing', me)
  }

  /** Puts this session on the profile, in place of any other. */
  async function begin() {
    settings = readSettings(await $.store.get('settings'))
    if (!canShow()) return rest()
    isActive = true
    if (since === 0) since = await $.clock.now()
    await findPlace()
    await draw({ settings, place })
    looking ??= $.clock.every(LOOK_MS, () => void inOrder(look))
    if (status === 'idle') restLater()
    await takeOver(await $.store.get('showing'))
    await sync()
  }

  /** Follows what other sessions did: took over, let go, or changed a choice. */
  async function look() {
    if (!isActive) return
    const holder = await $.store.get('showing')
    settings = readSettings(await $.store.get('settings'))
    if (holder === undefined && status !== 'idle' && canShow()) await takeOver(holder)
    else if (isShowing && holder !== me) {
      isShowing = false
      await draw({ link: 'elsewhere' })
    } else isShowing = holder === me
    await sync()
  }

  /** Takes this session off the profile until its next turn. */
  async function rest() {
    if (!isActive) return
    isActive = false
    since = 0
    for (const timer of [nudging, lingering, resting, looking]) timer?.cancel()
    nudging = lingering = resting = looking = undefined
    await hangUp()
    if (isShowing) {
      isShowing = false
      const held = await $.store.get('showing', { isVersioned: true })
      if (held.value === me) await $.store.delete('showing', { ifVersion: held.version })
    }
    if (canShow() || !isOn(settings)) await draw({ link: 'off', activity: await preview() })
  }

  function restLater() {
    resting?.cancel()
    resting = $.clock.after(REST_MS, () => void inOrder(rest))
  }

  function linger() {
    lingering?.cancel()
    lingering = $.clock.after(LINGER_MS, () => {
      if (toolsRunning > 0) return
      work = 'thinking'
      nudge()
    })
  }

  return {
    /** Readies what the pane shows, and learns whether this session is to show at all. */
    prepare: () =>
      inOrder(async () => {
        settings = readSettings(await $.store.get('settings'))
        await findPlace()
        await draw({ settings, place, isChangingId: false, activity: await preview() })
      }),

    onStatus(next: SessionState['status']) {
      if (next === status) return
      const wasIdle = status === 'idle'
      status = next
      if (wasIdle) {
        work = 'thinking'
        toolsRunning = 0
        resting?.cancel()
        if (isOn(settings)) isActive = true
        void inOrder(begin)
        return
      }
      if (next === 'idle' && isActive) restLater()
      nudge()
    },

    /** @returns what to call when the tool is done, when there is something to do */
    onTool(tool: string, isAgents: boolean): (() => void) | undefined {
      if (!isActive) return undefined
      if (isAgents) {
        // An agent's own steps stay private to it; that agents are at work shows.
        if (work === 'thinking' || work === 'delegating') {
          work = 'delegating'
          if (toolsRunning === 0) linger()
          nudge()
        }
        return undefined
      }
      lingering?.cancel()
      toolsRunning++
      work = moodOf(tool) ?? work
      nudge()

      return () => {
        toolsRunning = Math.max(0, toolsRunning - 1)
        if (toolsRunning === 0 && isActive) linger()
      }
    },

    /** Keeps a choice the person made, and shows the result. */
    choose: (edit: (settings: Settings) => Settings, { andShow = false } = {}) =>
      inOrder(async () => {
        const before = settings
        for (let isSet = false; !isSet; ) {
          const held = await $.store.get('settings', { isVersioned: true })
          settings = edit(readSettings(held.value))
          isSet = (await $.store.set('settings', settings, { ifVersion: held.version })).isSet
        }
        if (settings.appId !== before.appId) await hangUp()
        failures = 0
        refusedId = ''
        await draw({ settings, isChangingId: false, activity: await preview() })
        if (andShow) await begin()
        else await sync()
      }),

    /** Removes everything the plugin ever kept. */
    forget: () =>
      inOrder(async () => {
        settings = PRIVATE
        await rest()
        for (const key of await $.store.keys()) await $.store.delete(key)
        await draw({ settings, link: 'off', reason: '', appName: '', activity: await preview() })
      }),

    end: () => inOrder(rest),
  }
}
