import { signsWindow } from './signs.mjs'
import { roadsideWindow } from './roadside.mjs'

// Keep the two sources independent. A missing roadside inventory must not
// remove valid road geometry, and a slow refresh must not replace good data.
export function routeInventory(
  route,
  { signs = signsWindow, roadside = roadsideWindow, now = Date.now, timeout = 20000 } = {},
) {
  function layer(load) {
    let window,
      pending,
      timedOut = false,
      retryAt = 0
    function refresh(at) {
      if (pending || now() < retryAt) return pending
      timedOut = false
      pending = Promise.resolve()
        .then(() => load(route, at))
        .then((next) => {
          if (!(next.start <= at + 0.1 && next.end + 0.1 >= at && Array.isArray(next.rows)))
            throw Error()
          window = next
          retryAt = 0
        })
        .catch(() => {
          // Includes service throttling. One retry per minute at most.
          retryAt = now() + 60000
        })
        .finally(() => {
          pending = null
        })
      return pending
    }
    return async (start, end) => {
      const covers = () =>
        window &&
        window.start <= Math.max(0, start - 120) &&
        window.end + 0.1 >= Math.min(route.distance, end + 350)
      if (covers()) {
        const current = window
        // Start at most one request per source while we still have over a
        // kilometre of scenery to prepare. Do not block on this prefetch.
        if (
          current.end < route.distance &&
          current.end - end < Math.min(4800, (current.end - current.start) * 0.45)
        )
          refresh(Math.min(current.end, end + 350))
        return current
      }
      const job = refresh(start)
      if (job && !timedOut) {
        let timer
        try {
          await Promise.race([
            job,
            new Promise((resolve) => {
              timer = setTimeout(() => {
                timedOut = true
                resolve()
              }, timeout)
            }),
          ])
        } finally {
          clearTimeout(timer)
        }
      }
      // Keep the last valid approach signs at a window seam even if
      // the next request is slow. The router and tiles can fill gaps.
      return window && window.start <= end && window.end >= start ? window : { rows: [] }
    }
  }
  const road = layer(signs),
    nearby = layer(roadside)
  return async (start, end) => {
    const [main, supplemental] = await Promise.all([road(start, end), nearby(start, end)])
    return { signs: main.rows, supplemental }
  }
}

// The launch callback starts an isolated child process with an IPC channel.
// Only one section can be in flight. A broken session is retired permanently
// before the caller retries the incomplete section as a standalone export.
export function routeWorker({ signal, launch, timeout = 180000 }) {
  const stop = new AbortController()
  const lifetime = AbortSignal.any([signal, stop.signal])
  let task,
    child,
    current,
    ready = false,
    retired = false
  const finish = (ok) => {
    if (!current) return
    clearTimeout(current.timer)
    current.resolve(ok)
    current = null
  }
  function dispatch() {
    if (!ready || !current) return
    const { index } = current
    try {
      child.send({ index }, (error) => {
        if (error && current?.index === index) finish(false)
      })
    } catch {
      finish(false)
    }
  }
  function connect(process) {
    child = process
    child.on('message', (reply) => {
      if (!ready && reply?.ready === true) {
        ready = true
        dispatch()
        return
      }
      if (current && reply?.index === current.index) finish(reply.ok === true)
    })
    child.once('disconnect', () => finish(false))
  }
  function exited() {
    retired = true
    finish(false)
  }
  async function close() {
    retired = true
    finish(false)
    if (!task) return
    if (child?.connected) child.disconnect()
    const timer = setTimeout(() => stop.abort(), 1500)
    try {
      await task
    } finally {
      clearTimeout(timer)
    }
  }
  async function prepare(index) {
    signal.throwIfAborted()
    if (retired) return false
    if (current) throw Error('Another native section is being prepared.')
    if (!task) {
      try {
        task = launch(lifetime, connect).then(exited, exited)
      } catch {
        exited()
      }
    }
    const ok =
      child?.connected &&
      (await new Promise((resolve) => {
        current = { index, resolve, timer: setTimeout(() => finish(false), timeout) }
        dispatch()
      }))
    if (!ok) await close()
    signal.throwIfAborted()
    return !!ok
  }
  return { prepare, close }
}
