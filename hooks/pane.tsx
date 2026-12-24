import type { EngineInterface, RenderInput } from 'claude-code'

import type { Link, View } from '../types'
import { drawing } from './art'
import type { Picture } from './art'
import { elapsed, isSwitchOn, stateOf, turn } from './command'
import type { Switch } from './command'
import type { Presence } from './presence'
import { isAppId } from './settings'
import { changeView, readView } from './view'

const PORTAL = 'https://discord.com/developers/applications'

const TONES: Record<Link, string> = {
  live: 'success',
  connecting: 'warning',
  'no-discord': 'warning',
  off: 'inactive',
  elsewhere: 'inactive',
  'bad-id': 'error',
  'no-node': 'error',
  rejected: 'error',
  failed: 'error',
}

// Discord's own dark card, so the preview reads as what friends see.
const CARD = { ground: '#232428', edge: '#3f4147', strong: '#f2f3f5', plain: '#dbdee1', time: '#23a55a', button: '#4e5058' }

export async function drawPane($: EngineInterface, e: RenderInput<'Pane'>, presence: Presence | undefined) {
  const { Box, Text, Button, Input, Link: WebLink } = $.ui.resolve(e)
  const now = await readView($)
  const { settings, place, activity } = now
  const { title, detail } = stateOf(now)
  const isSetUp = settings.appId !== ''
  const tone = !isSetUp || settings.isPaused ? 'inactive' : TONES[now.link]

  if (e.props.placement === 'widget') {
    return (
      <Box gap="sm" alignItems="center">
        <Text color={tone}>●</Text>
        <Text maxLines={1}>{now.link === 'live' ? (activity.details ?? title) : title}</Text>
      </Box>
    )
  }

  const Heading = ({ text }: { text: string }) => (
    <Text dimColor size="footnote" weight="medium">
      {text}
    </Text>
  )

  if (!isSetUp || now.isChangingId) {
    return (
      <Box flexDirection="column" gap="lg">
        <Box flexDirection="column" gap="xs">
          <Text size="heading" weight="semibold">
            Show what you’re working on, on Discord
          </Text>
          <Text dimColor>
            Discord shows activity under an application, so this needs one of your own. It’s free. Until you add it,
            nothing runs and nothing is sent.
          </Text>
        </Box>
        <Box flexDirection="column" gap="sm">
          <Text>
            1. Open <WebLink href={PORTAL} label="Discord’s developer page" /> and choose New Application.
          </Text>
          <Text>
            2. Name it what friends should read after “Playing”, such as Vibe Coding. Discord refuses names with
            “Claude” in them.
          </Text>
          <Text>3. Copy its Application ID and paste it here.</Text>
        </Box>
        <Input
          key="app-id"
          label="Application ID"
          placeholder="17 to 20 digits"
          value={settings.appId}
          submitLabel="Save"
          onSubmit={text => {
            const appId = text.trim()
            if (!isAppId(appId)) {
              void changeView($, { reason: 'An Application ID is 17 to 20 digits.' })
              return
            }
            void presence?.choose(s => ({ ...s, appId, isPaused: false }), { andShow: true })
          }}
        />
        {now.reason !== '' && <Text color="error">{now.reason}</Text>}
        {isSetUp && (
          <Box>
            <Button
              key="keep"
              label="Cancel"
              onPress={() => changeView($, { isChangingId: false, reason: '' })}
            />
          </Box>
        )}
      </Box>
    )
  }

  const Toggle = ({ name, label, detail }: { name: Switch; label: string; detail: string }) => {
    const isOn = isSwitchOn(settings, place, name)

    return (
      <Box justifyContent="space-between" alignItems="center" gap="md">
        <Box flexDirection="column" flexShrink={1}>
          <Text>{label}</Text>
          <Text dimColor size="footnote">
            {detail}
          </Text>
        </Box>
        <Button
          key={name}
          label={isOn ? 'On' : 'Off'}
          variant={isOn ? 'primary' : 'secondary'}
          onPress={() => presence?.choose(turn(name, !isOn, place))}
        />
      </Box>
    )
  }

  const time = activity.timestamps && elapsed(activity, await $.clock.now())
  const needsRetry = now.link === 'no-node' || now.link === 'failed' || now.link === 'bad-id'

  return (
    <Box flexDirection="column" gap="lg">
      <Box justifyContent="space-between" alignItems="center" gap="md">
        <Box gap="sm" flexShrink={1}>
          <Text color={tone}>●</Text>
          <Box flexDirection="column" flexShrink={1}>
            <Text weight="semibold">{title}</Text>
            <Text dimColor size="footnote">
              {detail}
            </Text>
          </Box>
        </Box>
        {needsRetry && !settings.isPaused ? (
          <Button key="retry" label="Try again" onPress={() => presence?.choose(s => s, { andShow: true })} />
        ) : (
          <Button
            key="pause"
            label={settings.isPaused ? 'Resume' : 'Pause'}
            variant={settings.isPaused ? 'primary' : 'secondary'}
            onPress={() => presence?.choose(s => ({ ...s, isPaused: !settings.isPaused }), { andShow: true })}
          />
        )}
      </Box>

      <Box flexDirection="column" gap="sm">
        <Heading text={now.link === 'live' ? 'What friends see now' : 'What friends will see'} />
        <Box
          flexDirection="column"
          gap="sm"
          padding="md"
          borderStyle="round"
          borderColor={CARD.edge}
          backgroundColor={CARD.ground}
        >
          <Box gap="md" alignItems="center">
            {await portrait($, e, now)}
            <Box flexDirection="column" flexShrink={1}>
              <Text color={CARD.strong} weight="semibold">
                {now.appName || 'Your application'}
              </Text>
              {activity.details && <Text color={CARD.plain}>{activity.details}</Text>}
              {activity.state && <Text color={CARD.plain}>{activity.state}</Text>}
              {time && <Text color={CARD.time}>{time}</Text>}
            </Box>
          </Box>
          {activity.buttons && (
            <Box justifyContent="center" paddingY="xs" backgroundColor={CARD.button}>
              <Text color={CARD.strong}>{activity.buttons[0]?.label}</Text>
            </Box>
          )}
        </Box>
        <Text dimColor size="footnote">
          Discord is told nothing about your work beyond this card.
        </Text>
      </Box>

      <Box flexDirection="column" gap="md">
        <Heading text="Always" />
        <Toggle name="doing" label="What Claude is doing" detail="Such as “Editing files”. Never which files." />
        <Toggle name="time" label="Elapsed time" detail="Since this stretch of work began." />
        <Toggle name="art" label="Status pictures" detail="Needs the pictures from the plugin’s art folder uploaded to your application." />
      </Box>

      <Box flexDirection="column" gap="md">
        <Heading text="Only in this project" />
        <Toggle
          name="name"
          label="Project name"
          detail={isSwitchOn(settings, place, 'name') ? `Showing “${place.name}”.` : `Would show “${place.name}”.`}
        />
        {place.repo !== '' && (
          <Toggle
            name="repo"
            label="Repository button"
            detail={
              isSwitchOn(settings, place, 'repo')
                ? `Links to github.com/${place.repo}.`
                : `Would name github.com/${place.repo}, even if it’s private.`
            }
          />
        )}
      </Box>

      <Input
        key="line"
        label="Your own line"
        placeholder="Shipping something small"
        value={settings.line}
        submitLabel="Save"
        onSubmit={text => void presence?.choose(s => ({ ...s, line: text.trim() }))}
      />

      <Box justifyContent="space-between" alignItems="center" gap="md">
        <Text dimColor size="footnote">
          Application {settings.appId}
        </Text>
        <Button
          key="change-id"
          label="Change"
          onPress={() => changeView($, { isChangingId: true, reason: '' })}
        />
      </Box>
    </Box>
  )
}

/** The status picture, or a stand-in for the application's own icon. */
function portrait($: EngineInterface, e: RenderInput<'Pane'>, { activity }: View) {
  const picture = (activity.assets?.large_image ?? 'app') as Picture
  if (e.surface === 'terminal') {
    const { Text } = $.ui.resolve(e)
    return <Text color={CARD.time}>◉</Text>
  }
  const { Svg } = $.ui.resolve(e)

  return <Svg source={drawing(picture)} alt={activity.assets?.large_text ?? 'Your application’s icon'} width={64} height={64} />
}
