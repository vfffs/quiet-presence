// A stand-in for Discord's pipe, so no test touches a real Discord profile.

import net from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { decoder, encode } from '../bridge/discord.mjs'

let made = 0

export function fakePath() {
  const name = `quiet-presence-test-${process.pid}-${++made}`
  return process.platform === 'win32' ? `\\\\?\\pipe\\${name}` : join(tmpdir(), name)
}

export async function fakeDiscord(path = fakePath(), { refuse } = {}) {
  const heard = []
  const waiting = []
  const sockets = new Set()

  const server = net.createServer(socket => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
    socket.on('error', () => {})
    socket.on('data', decoder((op, message) => {
      heard.push({ op, message, at: performance.now() })
      waiting.splice(0).forEach(check => check())
      if (op === 0 && refuse) {
        socket.write(encode(2, { code: 4000, message: 'Invalid Client ID' }))
      } else if (op === 0) {
        const ready = encode(1, {
          cmd: 'DISPATCH',
          evt: 'READY',
          data: { v: 1, user: { id: '42', username: 'private-account-name' } },
        })
        // Split on purpose: a pipe may deliver a frame in pieces.
        socket.write(ready.subarray(0, 5))
        setTimeout(() => socket.write(ready.subarray(5)), 10)
      } else if (message?.cmd === 'SET_ACTIVITY') {
        const { activity } = message.args
        socket.write(encode(1, {
          cmd: 'SET_ACTIVITY',
          evt: null,
          nonce: message.nonce,
          data: activity ? { ...activity, name: 'My App', application_id: '1' } : null,
        }))
      }
    }))
  })
  await new Promise(resolve => server.listen(path, resolve))

  const activities = () => heard.filter(one => one.message?.cmd === 'SET_ACTIVITY')
  return {
    path,
    heard,
    activities,
    connections: () => sockets.size,
    /** Resolves once `test` is true of what was heard; fails after `ms`. */
    until: (test, ms = 5_000) =>
      new Promise((resolve, reject) => {
        const late = setTimeout(() => reject(new Error('fake Discord waited too long')), ms)
        const check = () => {
          if (!test()) return waiting.push(check)
          clearTimeout(late)
          resolve()
        }
        check()
      }),
    /** Safe to call twice. */
    close: () =>
      new Promise(resolve => {
        server.close(() => resolve())
        sockets.forEach(socket => socket.destroy())
      }),
  }
}
