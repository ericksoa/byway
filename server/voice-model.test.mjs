import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import test from 'node:test'
import { createSpeechQueue } from './voice-model.mjs'

const wav = Buffer.alloc(88)
wav.write('RIFF')
function fixture(t) {
  const children = []
  const launch = (_url, args, options) => {
    const c = new EventEmitter()
    Object.assign(c, {
      pid: 1 + children.length,
      args,
      options,
      messages: [],
      ref() {
        this.idle = false
      },
      unref() {
        this.idle = true
      },
      send(job) {
        this.messages.push(job)
      },
      kill(signal) {
        this.stop = signal
      },
      reply(audio = wav) {
        this.emit('message', { id: this.messages.at(-1).id, wav: audio })
      },
    })
    children.push(c)
    return c
  }
  t.after(() => {
    for (const c of children) c.emit('exit')
  })
  return { children, speak: createSpeechQueue({ launch, timeout: 2000, poll: 10 }) }
}
test('one isolated child handles the cast serially and receives only the text and stock voice over IPC', async (t) => {
  const { children, speak } = fixture(t)
  await assert.rejects(
    speak('already stale', () => false),
    /Chapter changed/,
  )
  assert.equal(children.length, 0)
  const first = speak('The waterfront.', () => true, 'af_heart')
  const stale = speak('Abandoned turn.', () => false)
  const second = speak('The bridge.')
  const [c] = children
  assert.deepEqual(c.options.env, { LANG: 'C' })
  assert.deepEqual(c.options.execArgv, [])
  assert.deepEqual(c.args, ['--synthesis-worker'])
  assert.deepEqual(c.messages, [{ id: 2, text: 'The waterfront.', voice: 'af_heart' }])
  c.reply()
  await assert.rejects(stale, /Chapter changed/)
  assert.equal(await first, wav)
  assert.equal(c.messages.at(-1).text, 'The bridge.')
  assert.equal(c.messages.at(-1).voice, 'am_michael')
  c.reply()
  assert.equal(await second, wav)
  assert.equal(children.length, 1)
  assert.equal(c.idle, true)
})

test('seek cancels blocked inference, discards stale queued work and waits for the old child to exit', async (t) => {
  const { children, speak } = fixture(t)
  let active = true
  const old = assert.rejects(
    speak('old', () => active),
    /Chapter changed/,
  )
  const waiting = assert.rejects(
    speak('also old', () => active),
    /Chapter changed/,
  )
  const fresh = speak('new')
  active = false
  await Promise.all([old, waiting])
  const [c] = children
  assert.equal(c.stop, 'SIGKILL')
  assert.equal(children.length, 1)
  c.reply()
  c.emit('exit', null, 'SIGKILL')
  assert.equal(children.length, 2)
  assert.deepEqual(
    children[1].messages.map((m) => m.text),
    ['new'],
  )
  children[1].reply()
  assert.equal(await fresh, wav)
})

test('worker errors are redacted and a crashed model cannot poison later requests', async (t) => {
  const { children, speak } = fixture(t)
  const failed = assert.rejects(speak('private text'), /^Error: Local narration unavailable\.$/)
  const retry = speak('next')
  children[0].emit('error', Error('private model path and private text'))
  assert.equal(children[0].stop, 'SIGKILL')
  children[0].emit('exit', 1)
  await failed
  children[1].reply()
  assert.equal(await retry, wav)
  const corrupt = assert.rejects(speak('bad output'), /unavailable/)
  children[1].reply(null)
  await corrupt
  const last = speak('retry')
  children[1].reply()
  assert.equal(await last, wav)
})
