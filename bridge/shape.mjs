// Everything quiet-presence can ever send to Discord is built in this file.
//
// Two places use it: the helper that does the sending, and the preview in the
// /presence pane. So the preview shows what goes out, and a field that is not
// listed here can't go out at all.

const LONGEST = 128 // the limit Discord's own discord-rpc library gives for one line
const REPO = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/
const ART = /^[a-z][a-z0-9_]{1,31}$/

/** One tidy line of text, or undefined when there is nothing worth showing. */
function line(value) {
  if (typeof value !== 'string') return undefined
  const flat = value.replace(/[\s\p{Cc}]+/gu, ' ').trim()
  if (flat.length < 2) return undefined // Discord refuses a single character
  if (flat.length <= LONGEST) return flat
  let cut = ''
  for (const character of flat) {
    if (cut.length + character.length > LONGEST - 1) break
    cut += character
  }
  return `${cut}…`
}

/** Turns what the plugin wants to show into what Discord is sent. */
export function shape(wanted) {
  const activity = {}
  const doing = line(wanted.doing)
  const about = line(wanted.about)

  if (doing) activity.details = doing
  if (about) activity.state = about
  if (Number.isSafeInteger(wanted.since) && wanted.since > 0) {
    activity.timestamps = { start: wanted.since }
  }
  if (typeof wanted.art === 'string' && ART.test(wanted.art)) {
    activity.assets = { large_image: wanted.art, ...(doing && { large_text: doing }) }
  }
  // Only ever a github.com address, put together here from "owner/name".
  if (typeof wanted.repo === 'string' && REPO.test(wanted.repo)) {
    activity.buttons = [{ label: 'View repository', url: `https://github.com/${wanted.repo}` }]
  }

  return activity
}
