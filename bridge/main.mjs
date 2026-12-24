// Started by hooks/presence.ts, as: node --permission … main.mjs <application id>

import { pipePaths, serve } from './discord.mjs'

serve({ clientId: process.argv[2], paths: pipePaths(process.platform, process.env) })
