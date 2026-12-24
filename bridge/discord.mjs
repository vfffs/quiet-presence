// The conversation with Discord.
//
// Discord's desktop app listens on a local pipe for programs that want to set
// an activity. This file speaks to that pipe and to nothing else: its one
// import can open connections, and the only address it is ever given is a pipe
// on this computer. No internet address, file or program appears anywhere here.

import net from 'node:net'

import { shape } from './shape.mjs'

const HANDSHAKE = 0
const FRAME = 1
const CLOSE = 2
const PING = 3
const PONG = 4

const UNKNOWN_APPLICATION = 4000
const LARGEST_FRAME = 256 * 1024

const TIMING = {
  sendGapMs: 5_000, // Discord drops updates that come much faster than this
  handshakeMs: 8_000,
  retryMs: [3_000, 10_000, 30_000, 60_000],
}

export function encode(op, payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8')
  const head = Buffer.alloc(8)
  head.writeUInt32LE(op, 0)
  head.writeUInt32LE(body.length, 4)
  return Buffer.concat([head, body])
}

/** Puts frames back together from however the pipe happened to split them. */
export function decoder(onFrame) {
  let held = Buffer.alloc(0)
  return chunk => {
    held = Buffer.concat([held, chunk])
    while (held.length >= 8) {
      const size = held.readUInt32LE(4)
      if (size > LARGEST_FRAME) throw new Error('frame too large')
      if (held.length < 8 + size) return
      const op = held.readUInt32LE(0)
      const body = held.toString('utf8', 8, 8 + size)
      held = held.subarray(8 + size)
      onFrame(op, body ? JSON.parse(body) : undefined)
    }
  }
}

/** Where Discord's pipe can be: one place on Windows, a few elsewhere. */
export function pipePaths(platform, env) {
  const numbers = Array.from({ length: 10 }, (_, n) => n)
  if (platform === 'win32') return numbers.map(n => `\\\\?\\pipe\\discord-ipc-${n}`)

  const folder = env.XDG_RUNTIME_DIR || env.TMPDIR || env.TMP || env.TEMP || '/tmp'
  const base = folder.replace(/\/+$/, '')
  return ['', '/app/com.discordapp.Discord', '/snap.discord'].flatMap(inner =>
    numbers.map(n => `${base}${inner}/discord-ipc-${n}`),
  )
}

function openPipe(path) {
  return new Promise(resolve => {
    const socket = net.createConnection({ path })
    socket.once('connect', () => resolve(socket))
    socket.once('error', () => resolve(undefined))
  })
}

/**
 * Keeps one activity on the person's profile for as long as it runs, across
 * Discord restarting or not being open yet.
 */
export function createLink({ clientId, paths, report, ...timing }) {
  const { sendGapMs, handshakeMs, retryMs } = { ...TIMING, ...timing }

  let socket // the live connection, once Discord has said it is ready
  let trying // a connection still waiting for that
  let isStopped = false
  let failures = 0
  let retryTimer
  let sendTimer
  let nonce = 0
  let wanted = 'null' // what should be on the profile, as JSON
  let sent = 'null' // what this connection was last told
  let sentAt = -Infinity

  function flush() {
    if (!socket || sendTimer || wanted === sent) return
    const wait = sentAt + sendGapMs - performance.now()
    if (wait > 0) {
      // Only the newest activity is sent when the gap is over.
      sendTimer = setTimeout(() => {
        sendTimer = undefined
        flush()
      }, wait)
      return
    }
    send()
  }

  function send() {
    sent = wanted
    sentAt = performance.now()
    const activity = JSON.parse(wanted)
    const args = { pid: process.pid, ...(activity && { activity }) }
    socket.write(encode(FRAME, { cmd: 'SET_ACTIVITY', nonce: String(++nonce), args }))
  }

  function onAnswer(message) {
    if (message?.cmd !== 'SET_ACTIVITY') return
    if (message.evt === 'ERROR') {
      report({ state: 'rejected', reason: String(message.data?.message ?? '').slice(0, 200) })
    } else if (message.data) {
      report({ state: 'shown', name: String(message.data.name ?? '').slice(0, 128) })
    }
  }

  /** Tries one pipe; resolves true once Discord answers that it is ready. */
  async function join(path) {
    const candidate = await openPipe(path)
    if (!candidate) return false
    if (isStopped) {
      candidate.destroy()
      return false
    }
    trying = candidate

    return new Promise(resolve => {
      const timer = setTimeout(() => candidate.destroy(), handshakeMs)
      const read = decoder((op, message) => {
        if (op === PING) candidate.write(encode(PONG, message ?? {}))
        else if (op === CLOSE) {
          if (message?.code === UNKNOWN_APPLICATION) {
            report({ state: 'bad-id' })
            stop()
          }
          candidate.destroy()
        } else if (op !== FRAME) return
        else if (message?.evt === 'READY') {
          // Discord also describes the person's account here. It isn't read.
          clearTimeout(timer)
          failures = 0
          sent = 'null'
          trying = undefined
          socket = candidate
          report({ state: 'connected' })
          resolve(true)
          flush()
        } else onAnswer(message)
      })

      candidate.on('data', chunk => {
        try {
          read(chunk)
        } catch {
          candidate.destroy() // not something Discord would send
        }
      })
      candidate.on('error', () => {})
      candidate.on('close', () => {
        clearTimeout(timer)
        resolve(false)
        if (socket !== candidate) return
        socket = undefined
        if (isStopped) return
        report({ state: 'no-discord' })
        retryTimer = setTimeout(connect, retryMs[0])
      })
      candidate.write(encode(HANDSHAKE, { v: 1, client_id: clientId }))
    })
  }

  async function connect() {
    for (const path of paths) {
      if (isStopped) return
      if (await join(path)) return
    }
    if (isStopped) return
    report({ state: 'no-discord' })
    retryTimer = setTimeout(connect, retryMs[Math.min(failures++, retryMs.length - 1)])
  }

  function show(activity) {
    wanted = JSON.stringify(activity)
    flush()
  }

  function stop() {
    if (isStopped) return
    isStopped = true
    clearTimeout(retryTimer)
    clearTimeout(sendTimer)
    trying?.destroy()
    if (!socket) return
    if (sent !== 'null') {
      wanted = 'null'
      send()
    }
    socket.end()
  }

  connect()
  return { show, stop }
}

/**
 * Runs the link from standard input: {"show": {…}} or {"show": null}, one a
 * line. Ends with standard input, so it can't outlive the session behind it.
 */
export function serve({ clientId, paths, ...timing }) {
  const report = status => process.stdout.write(`${JSON.stringify(status)}\n`)
  if (!/^\d{17,20}$/.test(clientId ?? '')) {
    report({ state: 'bad-id' })
    return
  }

  const link = createLink({ clientId, paths, report, ...timing })
  let held = ''
  process.stdin.setEncoding('utf8')
  process.stdin.on('data', chunk => {
    const lines = (held + chunk).split('\n')
    held = lines.pop()
    for (const one of lines) {
      try {
        const { show } = JSON.parse(one)
        link.show(show ? shape(show) : null)
      } catch {
        // Not a line of ours.
      }
    }
  })
  process.stdin.once('end', () => {
    link.stop()
    setTimeout(() => process.exit(), 500)
  })
}
