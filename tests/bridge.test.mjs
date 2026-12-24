// node --test --test-timeout=8000 tests/bridge.test.mjs

import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { createLink, decoder, encode, pipePaths } from '../bridge/discord.mjs'
import { shape } from '../bridge/shape.mjs'
import { fakeDiscord, fakePath } from './fake-discord.mjs'

const ID = '123456789012345678'
const bridge = fileURLToPath(new URL('../bridge', import.meta.url))
const tests = fileURLToPath(new URL('.', import.meta.url)).replace(/[\\/]$/, '')
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))

function link(paths, extra) {
  const states = []
  const made = createLink({
    clientId: ID,
    paths,
    report: status => states.push(status),
    sendGapMs: 0,
    retryMs: [50],
    ...extra,
  })
  return { ...made, states }
}

function lockedDown(file, args = []) {
  const child = spawn(
    process.execPath,
    ['--permission', `--allow-fs-read=${bridge}`, `--allow-fs-read=${tests}`, `${tests}/${file}`, ...args],
    { cwd: bridge, env: { ...process.env, NODE_OPTIONS: '' } },
  )
  let out = ''
  let err = ''
  child.stdout.on('data', text => (out += text))
  child.stderr.on('data', text => (err += text))
  return { child, out: () => out, err: () => err }
}

test('only listed fields can leave', () => {
  const activity = shape({
    doing: '  Editing\n files ',
    about: 'x',
    since: 1_700_000_000_000,
    art: '../../secret',
    repo: 'evil.example/path?x=/a/b',
    prompt: 'my private prompt',
    cwd: 'C:\\Users\\me\\secret',
  })
  assert.deepEqual(activity, {
    details: 'Editing files',
    timestamps: { start: 1_700_000_000_000 },
  })
})

test('long text is cut at the limit without splitting an emoji', () => {
  const { details } = shape({ doing: '😀'.repeat(100) })
  assert.ok(details.length <= 128)
  assert.match(details, /^(😀)+…$/u)
})

test('a repository can only become a github.com address', () => {
  assert.equal(shape({ repo: 'me/tool.js' }).buttons[0].url, 'https://github.com/me/tool.js')
  for (const repo of ['me', 'me/', '/tool', 'me/tool/x', 'me/tool?x', 'http://a/b', 'a@b/c', ' me/tool']) {
    assert.equal(shape({ repo }).buttons, undefined, repo)
  }
})

test('frames survive being split and joined', () => {
  const seen = []
  const read = decoder((op, message) => seen.push([op, message]))
  const bytes = Buffer.concat([encode(1, { a: 'é' }), encode(3, { b: 2 })])
  for (const byte of bytes) read(Buffer.from([byte]))
  read(bytes)
  assert.deepEqual(seen, [[1, { a: 'é' }], [3, { b: 2 }], [1, { a: 'é' }], [3, { b: 2 }]])
  assert.throws(() => read(Buffer.from([1, 0, 0, 0, 255, 255, 255, 127])), /too large/)
})

test('the pipe is always on this computer', () => {
  assert.equal(pipePaths('win32', {})[0], '\\\\?\\pipe\\discord-ipc-0')
  assert.equal(pipePaths('darwin', { TMPDIR: '/var/x/' })[9], '/var/x/discord-ipc-9')
  assert.ok(pipePaths('linux', { XDG_RUNTIME_DIR: '/run/user/1' }).includes(
    '/run/user/1/app/com.discordapp.Discord/discord-ipc-0',
  ))
})

test('shows, confirms and clears an activity', async t => {
  const discord = await fakeDiscord()
  t.after(() => discord.close())
  const { show, stop, states } = link([fakePath(), discord.path])
  show(shape({ doing: 'Editing files' }))
  await discord.until(() => discord.activities().length === 1)

  assert.deepEqual(discord.heard[0].message, { v: 1, client_id: ID })
  assert.deepEqual(discord.activities()[0].message.args, {
    pid: process.pid,
    activity: { details: 'Editing files' },
  })
  await pause(50)
  assert.deepEqual(states, [{ state: 'connected' }, { state: 'shown', name: 'My App' }])

  stop()
  await discord.until(() => discord.activities().length === 2)
  assert.deepEqual(discord.activities()[1].message.args, { pid: process.pid })
  // Windows takes a moment to let go of a pipe.
  for (let i = 0; i < 40 && discord.connections(); i++) await pause(25)
  assert.equal(discord.connections(), 0)
})

test('a burst sends the first and the newest, never the ones between', async t => {
  const discord = await fakeDiscord()
  t.after(() => discord.close())
  const { show, stop } = link([discord.path], { sendGapMs: 300 })
  show({ details: 'one' })
  await discord.until(() => discord.activities().length === 1)
  for (const details of ['two', 'three', 'four', 'five']) show({ details })
  await pause(500)
  const sent = discord.activities()
  assert.deepEqual(sent.map(one => one.message.args.activity.details), ['one', 'five'])
  assert.ok(sent[1].at - sent[0].at >= 290)
  stop()
})

test('the same activity is not sent twice', async t => {
  const discord = await fakeDiscord()
  t.after(() => discord.close())
  const { show, stop } = link([discord.path])
  show({ details: 'same' })
  await discord.until(() => discord.activities().length === 1)
  show({ details: 'same' })
  await pause(100)
  assert.equal(discord.activities().length, 1)
  stop()
})

test('comes back when Discord restarts', async t => {
  const first = await fakeDiscord()
  t.after(() => first.close())
  const { show, stop, states } = link([first.path])
  show({ details: 'still here' })
  await first.until(() => first.activities().length === 1)
  await first.close()
  await pause(120)
  assert.equal(states.at(-1).state, 'no-discord')

  const second = await fakeDiscord(first.path)
  t.after(() => second.close())
  await second.until(() => second.activities().length === 1)
  assert.equal(second.activities()[0].message.args.activity.details, 'still here')
  stop()
})

test('an unknown application is reported once and not retried', async t => {
  const discord = await fakeDiscord(undefined, { refuse: true })
  t.after(() => discord.close())
  const { show, states } = link([discord.path])
  show({ details: 'x' })
  await pause(300)
  assert.deepEqual(states, [{ state: 'bad-id' }])
  assert.equal(discord.heard.length, 1)
})

test('a malformed application id never reaches Discord', async () => {
  const child = spawn(process.execPath, [`${bridge}/main.mjs`, '../../123'])
  let out = ''
  child.stdout.on('data', text => (out += text))
  const [code] = await once(child, 'exit')
  assert.equal(code, 0)
  assert.equal(out, '{"state":"bad-id"}\n')
})

test('locked down, the helper works, stays quiet about the account and ends with its session', async t => {
  const discord = await fakeDiscord()
  t.after(() => discord.close())
  const { child, out, err } = lockedDown('launch.mjs', [ID, discord.path])
  child.stdin.write('not json\n{"show":{"doing":"Running')
  child.stdin.write(' commands","prompt":"private"}}\n')
  await discord.until(() => discord.activities().length === 1)
  assert.deepEqual(discord.activities()[0].message.args, {
    pid: child.pid,
    activity: { details: 'Running commands' },
  })

  const ended = once(child, 'exit')
  const from = performance.now()
  child.stdin.end()
  await ended
  assert.ok(performance.now() - from < 2_000)
  assert.deepEqual(discord.activities().at(-1).message.args, { pid: child.pid })
  assert.equal(err(), '')
  assert.doesNotMatch(out(), /private/)
})

test('locked down, files and programs are out of reach', async () => {
  const { child, out } = lockedDown('probe.mjs')
  await once(child, 'exit')
  assert.deepEqual(JSON.parse(out()), {
    readHome: 'ERR_ACCESS_DENIED',
    readElsewhere: 'ERR_ACCESS_DENIED',
    write: 'ERR_ACCESS_DENIED',
    startProgram: 'ERR_ACCESS_DENIED',
  })
})
