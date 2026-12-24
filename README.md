# quiet-presence

Shows what you're doing in Claude Code on your Discord profile, without giving away what you're working on.

![Two example cards. By default the card says only "Editing files" and how long. With everything switched on it adds the project's name, a line of your own and a repository button. Below them are the nine status pictures.](docs/preview.png)

By default your friends see two things: what Claude is doing, such as "Editing files", and for how long. Your project's name, a link to its repository and a line of your own are there if you want them. You switch each one on yourself, and the name and link for one project at a time.

Type `/presence` to open its pane. The preview there is built by the same code that builds what Discord is sent.

## Install

In a terminal, at Claude Code's prompt:

```
/plugin install quiet-presence --marketplace vfffs/quiet-presence
```

Answer `y` to add the marketplace, then choose who it's for. This needs Claude Code 2.1.275 or newer.

Or from a shell:

```
claude plugin install quiet-presence --marketplace vfffs/quiet-presence
```

In the desktop app, click **+** next to the prompt box, then **Plugins**. Choose **Add marketplace**, enter `vfffs/quiet-presence`, then choose **Add plugin**.

## Set it up

Discord shows activity under an application, so you need one of your own. It's free.

1. Open <https://discord.com/developers/applications> and choose **New Application**.
2. Name it what friends should read after "Playing", such as Vibe Coding. Discord refuses names with "Claude" in them. You can add `art/app.png` as its icon.
3. Copy the **Application ID** from its General Information page.
4. Type `/presence` in Claude Code and paste the ID.

To have the card mention Claude, add a line of your own: `/presence say with Claude`.

You need the Discord desktop app and Node.js 22.13 or newer. Until you add an ID, no process runs and nothing is sent. So far it has been tested on Windows 11 with Node.js 22 only.

If the pane says you're on your profile but friends see nothing, check in Discord's settings that sharing your activity is on.

**Status pictures (optional).** In your application, open Rich Presence, Art Assets, and upload the other pictures from the `art` folder, keeping their names. They can take a few minutes to appear. Then switch on Status pictures in the pane.

## What leaves your computer

quiet-presence itself makes no internet connection. It hands the card in the preview to the Discord app on your computer, together with your Application ID and the helper's process number, which Discord's protocol asks for. Discord then shows the card on your profile, as it does for a game.

| | Shown |
| --- | --- |
| What Claude is doing, from a fixed list of nine phrases | Yes, unless you switch it off |
| How long you've been at it | Yes, unless you switch it off |
| Project name | Only in projects where you switch it on |
| "View repository" button (github.com only) | Only in projects where you switch it on |
| Your own line | Only if you write one |
| Prompts, replies, chat titles, commands, file names, paths | Never |

It never asks Claude Code for your prompts or replies. It hears whether Claude is busy, waiting or idle. Claude Code also hands it each tool call, and it reads only the tool's name (`hooks/register.tsx`). Chat titles are left out on purpose, because they are written from your prompts.

## How it works

- `hooks/` runs inside Claude Code. It picks a phrase and draws the pane.
- `bridge/` is one small Node process that holds Discord's local pipe open, since the card disappears when the pipe closes. It runs while Claude works and ends ten minutes after the last turn, when you pause, or when the session closes.
- `bridge/shape.mjs` builds everything that can be sent. To check what can leave, read that one file.

The helper runs under Node's permission model, so Node itself refuses it any file outside its own folder, any write and any other program. That model doesn't limit connections in the same way, so for those the code is what to check: `bridge/discord.mjs` opens connections in one place, and only to Discord's local pipe. There are no dependencies, so nothing is downloaded.

With several sessions open, the one whose turn started last is shown.

## Commands

`/presence` opens the pane. The rest is for the keyboard, or an app that can't show one:

```
/presence off                 pause: nothing is sent
/presence on                  resume
/presence name                switch this project's name on or off
/presence repo                switch this project's repository button on or off
/presence doing               switch what Claude is doing on or off
/presence time                switch the elapsed time on or off
/presence art                 switch the status pictures on or off
/presence say <line>          show a line of your own; leave it empty to remove it
/presence id <number>         set your Application ID
/presence forget              delete everything quiet-presence has kept
```

Your choices are kept in one file, `plugins/store/quiet-presence….json`, in your Claude Code settings folder. It names the folders of the projects where you switched something on. `/presence forget` empties it.

**Remove it.** Type `/presence forget`, then uninstall the plugin, or delete its folder if you copied it in by hand.

## Test it

```
node --test --test-timeout=8000 tests/bridge.test.mjs
claude plugin test .
```

The tests use a stand-in for Discord and never touch your profile.

## Credit

Made by [vfffs](https://github.com/vfffs). Inspired by [claude-discord-presence](https://github.com/mushroomTW/claude-discord-presence) by mushroomTW. The code and pictures here are new. Not made or endorsed by Discord or Anthropic.

## License

[MIT](LICENSE)
