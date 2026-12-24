// main.mjs with a fake pipe in place of Discord's, for bridge.test.mjs.

import { serve } from '../bridge/discord.mjs'

serve({ clientId: process.argv[2], paths: [process.argv[3]], sendGapMs: 100, retryMs: [100] })
