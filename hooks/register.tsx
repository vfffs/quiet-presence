import type { Register } from 'claude-code'

import { changeFrom, HINT, summary } from './command'
import { drawPane } from './pane'
import { createPresence } from './presence'
import type { Presence } from './presence'
import { readView } from './view'

const PANE = 'presence'
const TITLE = 'Discord presence'

export const register: Register = on => {
  let presence: Presence | undefined

  on('session.start', async ($, e, next) => {
    await presence?.end()
    presence = createPresence($, await $.session.id())
    await $.command.register({
      name: 'presence',
      description: 'Choose what Discord shows about your work, or pause it',
      argumentHint: `[${HINT}]`,
      immediate: true,
    })
    await presence.prepare()

    return next(e)
  })

  // Neither of these hears a prompt, a reply, a command or a file: the first
  // says only busy, waiting or idle, and of the second only the tool's name is
  // read. Both pass everything on untouched.
  on('session.state', (_, e, next) => {
    presence?.onStatus(e.status)

    return next(e)
  })

  on('tool.call', async (_, e, next) => {
    const finished = presence?.onTool(e.tool, e.agentId !== undefined)
    try {
      return await next(e)
    } finally {
      finished?.()
    }
  })

  on('session.end', async (_, e, next) => {
    if (e.reason !== 'clear') await presence?.end() // after /clear the session goes on

    return next(e)
  })

  on('command.run', { command: 'presence' }, async ($, e) => {
    const args = e.args.trim()
    const answer = (text: string) => ({ text, isTextDisplayOnly: true as const })

    if (args === '') {
      await presence?.prepare()
      const { isPlaced } = await $.ui.open({ id: PANE, title: TITLE })
      if (isPlaced) return answer('Opened Discord presence.')
    }
    if (args === 'forget') {
      await presence?.forget()
      return answer('Forgotten: the Application ID, your choices and your line. Nothing is sent.')
    }

    const change = changeFrom(args, await readView($))
    if (!change) return answer(summary(await readView($), await $.clock.now()))
    if (change.edit) await presence?.choose(change.edit, { andShow: change.andShow })

    return answer(change.text)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, ($, e) => drawPane($, e, presence))
}
