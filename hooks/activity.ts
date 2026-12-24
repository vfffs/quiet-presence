import type { Place, Settings, Wanted } from '../types'

export type Mood = keyof typeof MOODS

/** The words for each thing Claude can be seen doing; its key names its picture. */
export const MOODS = {
  thinking: 'Thinking it through',
  reading: 'Reading files',
  editing: 'Editing files',
  running: 'Running commands',
  browsing: 'Looking things up',
  delegating: 'Directing agents',
  connected: 'Using connected tools',
  waiting: 'Reviewing a step',
  resting: 'Between tasks',
} as const

const TOOLS: Record<string, Mood> = {
  Read: 'reading',
  Glob: 'reading',
  Grep: 'reading',
  LSP: 'reading',
  Edit: 'editing',
  MultiEdit: 'editing',
  Write: 'editing',
  NotebookEdit: 'editing',
  Bash: 'running',
  PowerShell: 'running',
  Monitor: 'running',
  WebFetch: 'browsing',
  WebSearch: 'browsing',
  Agent: 'delegating',
  Task: 'delegating',
  Workflow: 'delegating',
  SendMessage: 'delegating',
  AskUserQuestion: 'waiting',
}

/**
 * The mood a tool's name stands for, or undefined to leave the last one up.
 * Only the name is looked at: never a command, a file or a web address.
 */
export function moodOf(tool: string): Mood | undefined {
  if (Object.hasOwn(TOOLS, tool)) return TOOLS[tool]
  if (!tool.startsWith('mcp__')) return undefined

  return /chrome|browser/i.test(tool) ? 'browsing' : 'connected'
}

/** A project's name and GitHub repository, from its folder and git remote. */
export function placeOf(root: string, remote: string | null | undefined): Place {
  const name = root.split(/[\\/]/).filter(Boolean).at(-1) ?? ''
  const found = /^(?:https:\/\/|ssh:\/\/git@|git@)github\.com[:/]([^/\s]+\/[^/\s]+?)(?:\.git)?\/?$/.exec(
    remote ?? '',
  )

  return { root, name, repo: found?.[1] ?? '' }
}

/** What may be shown now, given the person's choices for this project. */
export function wantedFor(settings: Settings, place: Place, mood: Mood, since: number): Wanted {
  const choice = Object.hasOwn(settings.shared, place.root) ? settings.shared[place.root] : undefined
  const about = [choice?.name ? place.name : '', settings.line.trim()].filter(Boolean).join(' · ')

  return {
    ...(settings.showDoing && { doing: MOODS[mood] }),
    ...(about && { about }),
    ...(settings.showTime && since > 0 && { since }),
    ...(settings.useArt && { art: mood }),
    ...(choice?.repo && place.repo && { repo: place.repo }),
  }
}
