// Tries what the helper must never be able to do, under the helper's own flags.

import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'

const tries = {
  readHome: () => readFileSync(homedir()),
  readElsewhere: () => readFileSync(process.execPath),
  write: () => writeFileSync(new URL('./written.txt', import.meta.url), 'x'),
  startProgram: () => spawnSync(process.execPath, ['--version']),
}
const results = {}
for (const [name, attempt] of Object.entries(tries)) {
  try {
    attempt()
    results[name] = 'allowed'
  } catch (error) {
    results[name] = error.code
  }
}
console.log(JSON.stringify(results))
