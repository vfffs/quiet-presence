// claude plugin test <this plugin's folder>

import type { On } from 'claude-code'
import { describe, expect, mock, test } from 'claude-code/testing'

import type { Settings } from '../types'

const APP = '123456789012345678'
const ROOT = 'C:\\work\\secret-project'
const NOON = 1_800_000_000_000
const SURFACES = ['terminal', 'desktop', 'vscode', 'mobile'] as const

const PANE = {
  plugin: 'quiet-presence',
  component: 'Pane',
  requestId: 'presence',
  props: {
    title: 'Discord presence',
    isFocused: false,
    bodyColumns: 50,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

const SETTINGS: Settings = {
  appId: APP,
  isPaused: false,
  showDoing: true,
  showTime: true,
  useArt: false,
  line: '',
  shared: {},
}

type Said = { stream: 'stdout'; text: string } | { exit: { code: number; signal: null } }

type Beneath = {
  node?: string
  /** Whether the helper takes what it is sent, or never gets that far. */
  isDeaf?: boolean
  /** What the store says of who is showing, in place of what was written. */
  holder?: () => unknown
  bash?: unknown
}

/** Everything beneath the plugin: a session, a clock, a store and a helper that never runs. */
function world(on: On, stored: Record<string, unknown> = {}, beneath: Beneath = {}) {
  let timers = 0
  on('clock.*', (_, e, next) => {
    timers += 'ms' in e ? 1 : 0
    return next(e)
  })
  const kept = new Set(Object.keys(stored))
  on('store.set', { key: /./ }, (_, e, next) => (kept.add(e.key), next(e)))
  on('store.delete', { key: /./ }, (_, e, next) => (kept.delete(e.key), next(e)))
  on('store.get', { key: 'showing' }, (_, e, next) => {
    const holder = beneath.holder?.()
    return holder ? { value: holder } : next(e)
  })
  const clock = mock.clock(on, { now: NOON })
  mock.store(on, stored)
  on('command.register', () => ({ value: { command: 'presence' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.log', () => ({ value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.state', (_, e) => ({ status: e.status }))
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  on('session.id', () => ({ value: 'session-a' }))
  on('session.root', () => ({ value: ROOT }))
  on('session.repo', () => ({
    value: { root: ROOT, remote: 'git@github.com:me/secret-project.git', internal: false, name: null },
  }))
  on('tool.call', () => (beneath.bash ?? { result: {} }) as never)

  const opened: { argv: readonly string[]; cwd?: string; env?: Record<string, string> }[] = []
  const sent: Record<string, unknown>[] = []
  const said: Said[] = []
  let ended = 0
  let wake = () => {}
  const say = (...what: Said[]) => {
    said.push(...what)
    wake()
  }
  const status = (state: string, more = {}): Said => ({
    stream: 'stdout',
    text: `${JSON.stringify({ state, ...more })}\n`,
  })

  on('process.run', () => ({
    value: { exitCode: 0, stdout: `${beneath.node ?? 'v22.24.0'}\n`, stderr: '', isStdoutTruncated: false, isStderrTruncated: false },
  }))
  on('process.open', (_, e) => {
    opened.push({ argv: e.argv, cwd: e.cwd, env: e.env })
    if (!beneath.isDeaf) say(status('connected'))
    return { value: { token: `child-${opened.length}`, pid: 1 } as never }
  })
  on('process.send', (_, e) => {
    if ('text' in e) sent.push(JSON.parse(e.text) as Record<string, unknown>)
    if (!beneath.isDeaf) say(status('shown', { name: 'My App' }))
    return { value: undefined }
  })
  on('process.end', () => {
    ended++
    say({ exit: { code: 0, signal: null } })
    return { value: undefined }
  })
  on('process.read', async () => {
    while (said.length === 0) await new Promise<void>(resolve => (wake = resolve))
    return { value: said.shift() as never }
  })

  return { clock, opened, sent, say, status, kept, ended: () => ended, timers: () => timers }
}

const started = { cwd: ROOT, surface: 'desktop', isInteractive: false } as const

describe('off until set up', () => {
  test('without an application id, work starts no process and no timer', async ($, on) => {
    const { opened, sent, clock, timers } = world(on)

    await $.session.start(started)
    await $.session.state({ status: 'busy' })
    await $.tool.call({ tool: 'Bash', command: 'echo private' })
    await clock.advance(60_000)

    expect(opened).toHaveLength(0)
    expect(sent).toHaveLength(0)
    expect(timers()).toBe(0)
  })

  test('paused, nothing starts either', async ($, on) => {
    const { opened, clock } = world(on, { settings: { ...SETTINGS, isPaused: true } })
    await $.session.start(started)
    await $.session.state({ status: 'busy' })
    await clock.advance(60_000)
    expect(opened).toHaveLength(0)
  })
})

describe('what is sent', () => {
  test('by default, only what Claude is doing and since when', async ($, on) => {
    const { clock, sent } = world(on, { settings: SETTINGS })
    await $.session.start(started)
    await $.session.state({ status: 'busy' })
    await clock.advance(1_000)
    await $.tool.call({ tool: 'Edit', file_path: `${ROOT}\\diary.md`, old_string: 'a', new_string: 'b' })
    await clock.advance(1_000)

    expect(sent).toEqual([
      { show: { doing: 'Thinking it through', since: NOON } },
      { show: { doing: 'Editing files', since: NOON } },
    ])
    expect(JSON.stringify(sent)).not.toContain('secret-project')
    expect(JSON.stringify(sent)).not.toContain('diary')
  })

  test('a project shares its name and repository only once switched on there', async ($, on) => {
    const { clock, sent } = world(on, {
      settings: { ...SETTINGS, line: 'Shipping', shared: { [ROOT]: { name: true, repo: true } } },
    })
    await $.session.start(started)
    await $.session.state({ status: 'busy' })
    await clock.advance(1_000)
    expect(sent).toEqual([
      {
        show: {
          doing: 'Thinking it through',
          about: 'secret-project · Shipping',
          since: NOON,
          repo: 'me/secret-project',
        },
      },
    ])
  })

  test('another project sharing its name changes nothing here', async ($, on) => {
    const { clock, sent } = world(on, {
      settings: { ...SETTINGS, shared: { 'C:\\work\\public': { name: true, repo: true } } },
    })
    await $.session.start(started)
    await $.session.state({ status: 'busy' })
    await clock.advance(1_000)
    expect(JSON.stringify(sent)).not.toContain('secret-project')
  })

  test('damaged settings fall back to private ones', async ($, on) => {
    const { opened, clock } = world(on, { settings: { appId: 'C:\\evil.exe', shared: 'yes', line: 4 } })
    await $.session.start(started)
    await $.session.state({ status: 'busy' })
    await clock.advance(1_000)
    expect(opened).toHaveLength(0)
  })
})

describe('the helper', () => {
  test('is started locked down, from the plugin’s own folder', async ($, on) => {
    const { clock, opened } = world(on, { settings: SETTINGS })
    await $.session.start(started)
    await $.session.state({ status: 'busy' })
    await clock.advance(1_000)

    expect(opened).toHaveLength(1)
    const [{ argv, cwd, env } = { argv: [] }] = opened
    expect(argv[0]).toBe('node')
    expect(argv[1]).toBe('--permission')
    expect(argv.filter(one => one.startsWith('--allow'))).toHaveLength(1)
    // It may read one folder, the one it is in. The plugin's own folder can have
    // any name: Claude Code names an installed one for its version.
    const readable = (argv[2] ?? '').replace('--allow-fs-read=', '')
    expect(cwd).toMatch(/^([A-Za-z]:)?[\\/]/)
    expect([`${cwd}/bridge`, `${cwd}\\bridge`]).toContain(readable)
    expect([`${readable}/main.mjs`, `${readable}\\main.mjs`]).toContain(argv[3])
    expect(argv.at(-1)).toBe(APP)
    expect(env).toEqual({ NODE_OPTIONS: '' })
  })

  test('is not started by a Node that can’t lock it down', async ($, on) => {
    const { clock, opened } = world(on, { settings: SETTINGS }, { node: 'v20.11.0' })
    await $.session.start(started)
    await $.session.state({ status: 'busy' })
    await clock.advance(30_000)
    expect(opened).toHaveLength(0)

    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    expect(await ui.find({ type: 'Text', text: /Needs Node.js 22.13/ })).toBeDefined()
  })

  test('that keeps stopping is given up on, until the person tries again', async ($, on) => {
    const { clock, opened, say } = world(on, { settings: SETTINGS }, { isDeaf: true })
    await $.session.start(started)
    await $.session.state({ status: 'busy' })
    for (let i = 0; i < 12; i++) {
      await clock.advance(5_000)
      say({ exit: { code: 1, signal: null } })
    }
    const tries = opened.length
    expect(tries).toBeLessThan(6)
    await clock.advance(120_000)
    expect(opened).toHaveLength(tries)
  })

  test('an application Discord doesn’t know is not tried again', async ($, on) => {
    const { clock, opened, say, status } = world(on, { settings: SETTINGS })
    await $.session.start(started)
    await $.session.state({ status: 'busy' })
    await clock.advance(1_000)
    say(status('bad-id'))
    await clock.advance(60_000)
    expect(opened).toHaveLength(1)

    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    expect(await ui.find({ type: 'Text', text: /doesn’t know that application/ })).toBeDefined()
  })
})

describe('coming and going', () => {
  test('leaves ten minutes after the last turn, and returns with the next', async ($, on) => {
    const { clock, opened, sent, ended } = world(on, { settings: SETTINGS })
    await $.session.start(started)
    await $.session.state({ status: 'busy' })
    await clock.advance(1_000)
    await $.session.state({ status: 'idle' })
    await clock.advance(1_000)
    expect(sent.at(-1)).toEqual({ show: { doing: 'Between tasks', since: NOON } })
    expect(ended()).toBe(0)
    await clock.advance(10 * 60_000)
    expect(ended()).toBe(1)

    await $.session.state({ status: 'busy' })
    await clock.advance(1_000)
    expect(opened).toHaveLength(2)
    expect(sent.at(-1)).toEqual({ show: { doing: 'Thinking it through', since: clock.now() - 1_000 } })
  })

  test('a quick tool’s words stay a moment instead of flickering', async ($, on) => {
    const { clock, sent } = world(on, { settings: { ...SETTINGS, showTime: false } })
    await $.session.start(started)
    await $.session.state({ status: 'busy' })
    await clock.advance(1_000)
    for (const tool of ['Read', 'Grep', 'Read']) await $.tool.call({ tool } as never)
    await clock.advance(5_000)
    expect(sent.at(-1)).toEqual({ show: { doing: 'Reading files' } })
    await clock.advance(5_000)
    expect(sent.at(-1)).toEqual({ show: { doing: 'Thinking it through' } })
    expect(sent).toHaveLength(3)
  })

  test('another session taking over ends this one’s showing', async ($, on) => {
    let holder: unknown
    const { clock, ended } = world(on, { settings: SETTINGS }, { holder: () => holder })
    await $.session.start(started)
    await $.session.state({ status: 'busy' })
    await clock.advance(6_000)
    expect(ended()).toBe(0)
    holder = 'session-b'
    await clock.advance(6_000)
    expect(ended()).toBe(1)
  })

  test('the end of the session is the end of the helper; /clear is not', async ($, on) => {
    const { clock, ended } = world(on, { settings: SETTINGS })
    await $.session.start(started)
    await $.session.state({ status: 'busy' })
    await clock.advance(1_000)
    const end = { sessionId: 'session-a', resume: { id: 'session-a' } }
    await $.session.end({ ...end, reason: 'clear' })
    expect(ended()).toBe(0)
    await $.session.end({ ...end, reason: 'other' })
    expect(ended()).toBe(1)
  })
})

describe('the pane', () => {
  test('sets up from an application id, on every surface', async ($, on) => {
    const { clock, opened } = world(on)
    await $.session.start(started)
    for (const surface of SURFACES) {
      const ui = await $.ui.mount({ ...PANE, surface })
      expect(await ui.find({ type: 'Text', text: /choose New Application/ })).toBeDefined()
      await ui.input({ key: 'app-id', text: 'hello' })
      expect(await ui.find({ type: 'Text', text: /17 to 20 digits/ })).toBeDefined()
      expect(opened).toHaveLength(0)
      await ui.unmount()
    }

    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    await ui.input({ key: 'app-id', text: ` ${APP} ` })
    await clock.advance(1_000)
    expect(opened).toHaveLength(1)
    expect(await ui.find({ type: 'Text', text: /On your Discord profile/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: 'My App' })).toBeDefined()
  })

  test('shows what is sent, and a switch changes both', async ($, on) => {
    const { clock, sent } = world(on, { settings: { ...SETTINGS, showTime: false } })
    await $.session.start(started)
    await $.session.state({ status: 'busy' })
    await clock.advance(1_000)

    for (const surface of SURFACES) {
      const ui = await $.ui.mount({ ...PANE, surface })
      expect(await ui.find({ type: 'Text', text: 'Thinking it through' })).toBeDefined()
      expect(await ui.findAll({ type: 'Text', text: /^secret-project$/ })).toHaveLength(0)

      await ui.press({ key: 'name' })
      await clock.advance(1_000)
      expect(sent.at(-1)).toEqual({ show: { doing: 'Thinking it through', about: 'secret-project' } })
      expect(await ui.findAll({ type: 'Text', text: /^secret-project$/ })).toHaveLength(1)

      await ui.press({ key: 'name' })
      await clock.advance(1_000)
      expect(sent.at(-1)).toEqual({ show: { doing: 'Thinking it through' } })
      await ui.unmount()
    }
  })

  test('pause takes it down at once', async ($, on) => {
    const { clock, ended } = world(on, { settings: SETTINGS })
    await $.session.start(started)
    await $.session.state({ status: 'busy' })
    await clock.advance(1_000)
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    await ui.press({ key: 'pause' })
    expect(ended()).toBe(1)
    expect(await ui.find({ type: 'Text', text: 'Paused' })).toBeDefined()
    await clock.advance(60_000)
    expect(ended()).toBe(1)
  })

  test('minimized, it is one line', async ($, on) => {
    const { clock } = world(on, { settings: SETTINGS })
    await $.session.start(started)
    await $.session.state({ status: 'busy' })
    await clock.advance(1_000)
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop', props: { ...PANE.props, placement: 'widget' } })
    expect(await ui.findAll({ type: 'Text' })).toHaveLength(2)
    expect(await ui.find({ type: 'Text', text: 'Thinking it through' })).toBeDefined()
  })
})

describe('/presence', () => {
  const run = { command: 'presence', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80, isColorless: false } } as const

  test('answers the person, not the model', async ($, on) => {
    world(on, { settings: SETTINGS })
    await $.session.start(started)
    for (const args of ['', 'status', 'name on', 'say hi there', 'off', 'on', 'forget', 'id nope']) {
      const answer = await $.command.run({ ...run, args } as never)
      expect(answer.isTextDisplayOnly).toBe(true)
      expect(answer.context).toBe(undefined)
    }
  })

  test('forget leaves nothing behind', async ($, on) => {
    const { clock, ended, kept } = world(on, { settings: SETTINGS })
    await $.session.start(started)
    await $.session.state({ status: 'busy' })
    await clock.advance(1_000)
    expect([...kept].sort()).toEqual(['settings', 'showing'])
    await $.command.run({ ...run, args: 'forget' } as never)
    expect(ended()).toBe(1)
    expect([...kept]).toEqual([])
  })
})

test('tools, states and endings pass through unchanged', async ($, on) => {
  const answer = { result: { stdout: 'as it was' }, text: 'as it was' }
  world(on, { settings: SETTINGS }, { bash: answer })
  await $.session.start(started)
  expect(await $.session.state({ status: 'busy' })).toEqual({ status: 'busy' })
  expect(await $.tool.call({ tool: 'Bash', command: 'ls' })).toEqual(answer)
})
