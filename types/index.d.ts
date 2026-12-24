/** What the plugin asks to show. Every field is optional. */
export type Wanted = {
  /** What Claude is doing, such as "Editing files". */
  doing?: string
  /** The project's name or the person's own line, when they share one. */
  about?: string
  /** When this stretch of work began, in milliseconds. */
  since?: number
  /** The name of a picture uploaded to the person's Discord application. */
  art?: string
  /** A GitHub repository as "owner/name", when they share it. */
  repo?: string
}

/** What Discord is sent, field for field. */
export type Activity = {
  details?: string
  state?: string
  timestamps?: { start: number }
  assets?: { large_image: string; large_text?: string }
  buttons?: { label: string; url: string }[]
}

/** The person's choices, kept between sessions in the plugin's own store. */
export type Settings = {
  /** Their Discord application's id. Empty until set up: nothing runs. */
  appId: string
  isPaused: boolean
  showDoing: boolean
  showTime: boolean
  useArt: boolean
  /** A line of their own, shown under what Claude is doing. */
  line: string
  /** What each project shares, by its folder. A project not listed shares nothing. */
  shared: Record<string, Shared>
}

export type Shared = { name?: boolean; repo?: boolean }

/** The project the session is in. */
export type Place = {
  root: string
  name: string
  /** "owner/name" when its origin is on github.com, else empty. */
  repo: string
}

export type Link =
  | 'off'
  | 'connecting'
  | 'live'
  | 'elsewhere'
  | 'no-discord'
  | 'bad-id'
  | 'no-node'
  | 'rejected'
  | 'failed'

/** Everything the pane draws from. */
export type View = {
  settings: Settings
  place: Place
  link: Link
  /** Discord's own word for why, when it refused an update. */
  reason: string
  /** The application's name, as Discord confirmed it. */
  appName: string
  /** What is on the profile, or would be: the same object the helper builds. */
  activity: Activity
  isChangingId: boolean
}

declare module 'claude-code' {
  interface PluginState {
    'quiet-presence': { view: Shaped<View> }
  }
}
