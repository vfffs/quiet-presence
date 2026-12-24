/**
 * The command that starts the helper, or undefined when this Node can't lock
 * it down. Node's permission model then refuses it every file outside its own
 * folder, every write and every other program.
 */
export function helperCommand(version: string, root: string, appId: string): string[] | undefined {
  const [major = 0, minor = 0] = version.replace(/^v/, '').split('.').map(Number)
  const hasPermissions = major >= 24 || (major === 23 && minor >= 5) || (major === 22 && minor >= 13)
  if (!hasPermissions) return undefined

  const slash = root.includes('\\') ? '\\' : '/'
  const bridge = `${root}${slash}bridge`

  return [
    'node',
    '--permission',
    `--allow-fs-read=${bridge}`,
    // From 25, a locked-down Node needs this to open Discord's local pipe.
    ...(major >= 25 ? ['--allow-net'] : []),
    `${bridge}${slash}main.mjs`,
    appId,
  ]
}
