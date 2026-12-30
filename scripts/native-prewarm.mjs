import { parseArgs } from 'node:util'
import { prewarmNative } from '../server/native.mjs'

const controller = new AbortController()
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => controller.abort())
try {
  const { values } = parseArgs({
    options: {
      preset: { type: 'string' },
      hour: { type: 'string' },
      sections: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  })
  if (values.help)
    console.log('node scripts/native-prewarm.mjs [--preset sf-oakland] [--hour 16.45] [--sections 3]')
  else
    await prewarmNative({
      preset: values.preset,
      hour: Number(values.hour ?? 16.45),
      sections: Number(values.sections ?? 3),
      signal: controller.signal,
    })
} catch (error) {
  console.error(controller.signal.aborted ? 'Preparation cancelled.' : error.message)
  process.exitCode = controller.signal.aborted ? 130 : 1
}
