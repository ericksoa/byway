import { parseArgs } from 'node:util'
import { setTimeout as wait } from 'node:timers/promises'
import { existsSync } from 'node:fs'
import { nativeSession } from '../server/native.mjs'

if (existsSync('.env')) process.loadEnvFile('.env')
const session = nativeSession()
try {
  const { values } = parseArgs({
    options: {
      from: { type: 'string', default: 'San Francisco' },
      to: { type: 'string', default: 'Oakland' },
      hour: { type: 'string' },
      damp: { type: 'string' },
      weather: { type: 'string' },
      cycle: { type: 'string' },
      start: { type: 'string' },
      camera: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  })
  if (values.help) {
    console.log(
      'node scripts/native.mjs --from "San Francisco" --to "Oakland" [--start metres] [--camera chase|driver] [--hour 16.45] [--cycle 48] [--damp 0.8] [--weather clear|ice]',
    )
  } else {
    for (const name of ['hour', 'start', 'damp', 'cycle'])
      if (values[name] !== undefined) values[name] = Number(values[name])
    const id = session.start(values)
    for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => session.close())
    let previous
    while (true) {
      const status = session.status(id)
      if (status.state === 'error') throw Error(status.message)
      const line = [
        status.state,
        Math.round(status.distanceM) + ' m',
        status.paused ? 'paused' : status.rate + '×',
      ].join(' · ')
      if (line !== previous) console.log(line)
      previous = line
      if (status.state === 'done') break
      await wait(1000)
    }
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  await session.close()
}
