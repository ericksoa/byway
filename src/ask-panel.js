import { createElement, ScanEye, Mic, CornerDownLeft, X, Square, MessageCircle, Volume2 } from 'lucide'
import { startListening } from './microphone.js'
import { decodeLine } from './crew-player.js'
import { castRequest, hasCustomCast } from './casting.js'

const node = (tag, cls, text) => {
  const n = document.createElement(tag)
  n.className = cls
  if (text) n.textContent = text
  return n
}
const icon = (name) => createElement(name, { 'aria-hidden': 'true' })
function button(label, symbol, click, cls = '') {
  const n = node('button', cls)
  n.type = 'button'
  n.title = label
  n.setAttribute('aria-label', label)
  if (symbol) n.append(icon(symbol))
  else n.textContent = label
  n.onclick = click
  return n
}

// The road keeps moving. Always refer to the frame that prompted the
// question, even if the camera has turned by the time Whisper returns.
export function askPanel({
  parent,
  audio,
  config,
  read,
  topic,
  liveCast,
  tourId,
  native = false,
  observe,
}) {
  const dock = node('section', 'askDock' + (native ? ' nativeAsk' : ' glass'))
  dock.setAttribute('aria-label', 'Ask RoadLore')
  const actions = node('div', 'askActions')
  const direct = button('What’s that? (Q)', ScanEye, () => quick(), 'askDirect')
  const shortcut = node('kbd', '', 'Q')
  const caption = node('span', 'askCaption', 'What’s that?')
  const focusLabel = node('small', 'askFocus')
  caption.append(focusLabel)
  direct.append(caption, shortcut)
  const keyboard = button(
    'Type a question',
    MessageCircle,
    () => {
      open()
      field.focus()
    },
    'askType',
  )
  const mic = button('Ask by voice', Mic, () => listen(), 'askMic')
  mic.hidden = true
  const close = button('Close conversation', X, () => reset(), 'askClose')
  close.hidden = true
  const card = node('div', 'askCard')
  card.hidden = true
  const targets = node('div', 'askTargets')
  const state = node('div', 'askState')
  state.setAttribute('role', 'status')
  const question = node('div', 'askQuestion')
  const body = node('div', 'askText')
  const sources = node('div', 'askReferences')
  const choices = node('div', 'askChoices')
  const form = node('form', 'askForm')
  const field = node('input', '')
  field.type = 'text'
  field.maxLength = 500
  field.placeholder = 'Ask the crew…'
  field.setAttribute('aria-label', 'Ask the crew')
  field.autocomplete = 'off'
  const send = button('Send question', CornerDownLeft)
  send.type = 'submit'
  form.append(field, send)
  actions.append(direct, keyboard, mic, close)
  card.append(targets, question, state, body, sources, choices, form)
  dock.append(actions, card)
  parent.append(dock)
  let disposed = false,
    op,
    recorder,
    previous,
    typingView,
    answer,
    frame,
    stable,
    firstSeen = 0,
    last = -Infinity,
    castLive = false,
    listener = false
  config.then((settings) => {
    castLive = !!settings.castLive
    listener = settings.listening && !!navigator.mediaDevices?.getUserMedia && !!window.AudioWorkletNode
    mic.hidden = !listener
  })
  const sample = () => {
    const current = read()
    return { point: current.point, views: (current.views || []).slice(0, 6) }
  }
  function update(force = false) {
    if (disposed) return
    const time = performance.now()
    if (!force && time - last < 650) return
    last = time
    frame = sample()
    const sight = frame.views[0]
    if (stable !== sight?.key) {
      stable = sight?.key
      firstSeen = time
    }
    if (observe) observe(time - firstSeen > 600 ? stable : undefined)
    focusLabel.textContent = sight?.name || ''
    direct.title = sight ? 'Ask about ' + sight.name + ' (Q)' : 'What’s that? (Q)'
    if (!card.hidden && !op && !field.value && !previous) targetList(frame)
  }
  function targetList({ point, views }) {
    targets.replaceChildren()
    for (const v of views.slice(0, 4)) {
      const item = button(v.name, null, () => ask('What’s that?', { point, views }, v.key))
      item.title = v.name
      item.dataset.key = v.key
      targets.append(item)
    }
  }
  function open() {
    if (card.hidden) {
      card.hidden = false
      close.hidden = false
      keyboard.hidden = true
      dock.classList.add('asking')
      update(true)
      targetList(frame)
      state.textContent = 'Ask about the view or the neighborhood.'
    }
  }
  function setMic(active) {
    mic.classList.toggle('live', active)
    mic.replaceChildren(icon(active ? Square : Mic))
    mic.title = active ? 'Finish speaking' : 'Ask by voice'
    mic.setAttribute('aria-label', mic.title)
  }
  function cancel(resume = true) {
    op?.abort()
    op = null
    recorder = null
    setMic(false)
    answer = undefined
    audio.finishAnswer(resume)
    if (!native) parent.classList.remove('answering')
  }
  function reset() {
    cancel()
    card.hidden = true
    close.hidden = true
    keyboard.hidden = false
    dock.classList.remove('asking')
    if (!native) parent.classList.remove('answering')
    field.value = ''
    previous = typingView = undefined
    question.textContent = body.textContent = state.textContent = ''
    sources.replaceChildren()
    choices.replaceChildren()
    targets.replaceChildren()
  }
  function begin(view) {
    open()
    cancel(false)
    op = new AbortController()
    typingView = undefined
    dock.scrollTop = 0
    audio.interrupt()
    if (!native) parent.classList.add('answering')
    state.textContent = 'Thinking…'
    body.textContent = question.textContent = ''
    sources.replaceChildren()
    choices.replaceChildren()
    targetList(view)
    return op.signal
  }
  function error(err, signal) {
    if (signal.aborted || disposed) return
    state.textContent =
      err.name === 'NotAllowedError'
        ? 'Microphone access is off. Type your question below.'
        : err.message || 'Couldn’t answer that. Please try again.'
    cancel()
  }
  async function listen() {
    if (!listener || disposed) return
    if (recorder) {
      recorder.stop()
      return
    }
    const view = sample(),
      signal = begin(view)
    try {
      setMic(true)
      recorder = startListening({
        signal,
        onState: (s) => {
          state.textContent = {
            requesting: 'Waiting for the microphone…',
            listening: 'Listening… Pause to send.',
            transcribing: 'Transcribing on this Mac…',
          }[s]
        },
      })
      const text = await recorder.result
      if (signal.aborted) return
      recorder = null
      setMic(false)
      await ask(text, view, null, signal)
    } catch (err) {
      error(err, signal)
    }
  }
  function quick(view = sample()) {
    const first = view.views[0]
    return ask('What’s that?', view, first?.key)
  }
  async function ask(text, view, target, started, suggestion = false) {
    if (disposed || !text.trim()) return
    const signal = started || begin(view)
    question.textContent = text
    field.value = ''
    state.textContent = 'Thinking…'
    try {
      const live = (castLive || hasCustomCast()) && liveCast() && !audio.muted
      const response = await castRequest('/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...view,
          question: text,
          tourId,
          target,
          topic: topic(),
          previous,
          suggestion,
          live,
        }),
        signal,
      })
      if (!response.ok) throw Error('I couldn’t check this view. Please try again.')
      const result = await response.json()
      if (signal.aborted) return
      const line = result.lines[0]
      previous = result.token || previous
      for (const item of targets.children)
        item.classList.toggle('selected', item.dataset.key === result.key)
      answer = { speaker: line.speaker, title: result.title }
      state.replaceChildren()
      const who = node('strong', '', line.name)
      who.dataset.speaker = line.speaker
      const badge =
        result.scope === 'view'
          ? 'In view when you asked'
          : result.scope === 'nearby'
            ? 'Nearby'
            : result.scope === 'follow-up'
              ? 'Following up'
              : null
      state.append(who, document.createTextNode(' · ' + result.title))
      if (badge) state.prepend(node('small', 'askScope', badge))
      body.textContent = line.text
      for (const url of result.sources) {
        const link = node('a', '', new URL(url).hostname.replace(/^www\./, '') + ' ↗')
        link.href = url
        link.target = '_blank'
        link.rel = 'noopener'
        sources.append(link)
      }
      if (result.wiki) sources.append(node('small', '', 'Wikipedia contributors · CC BY-SA 4.0'))
      for (const next of result.suggestions)
        choices.append(button(next, null, () => ask(next, view, null, null, true)))
      if (audio.muted || !audio.ctx) {
        cancel()
        return
      }
      const clips = await decodeLine(audio, line, signal, castRequest)
      if (signal.aborted) return
      const play = () => {
        audio.interrupt()
        if (!native) parent.classList.add('answering')
        answer = { speaker: line.speaker, title: result.title }
        audio.speakAnswer(clips, line.gain, () => {
          answer = undefined
          if (!native) parent.classList.remove('answering')
          op = null
        })
      }
      sources.append(button('Replay answer', Volume2, play))
      play()
    } catch (err) {
      if (!signal.aborted && body.textContent) {
        sources.append(node('small', '', 'Speech unavailable. The answer is above.'))
        cancel()
      } else error(err, signal)
    }
  }
  field.oninput = () => {
    if (!field.value) typingView = null
    else typingView ??= sample()
  }
  form.onsubmit = (e) => {
    e.preventDefault()
    if (!field.value.trim()) return
    ask(field.value.trim(), typingView || sample())
    field.blur()
  }
  const keydown = (e) => {
    if (disposed || e.defaultPrevented || e.repeat || e.altKey || e.ctrlKey || e.metaKey) return
    if (!native && document.querySelector('dialog[open]')) return
    if (e.key === 'Escape' && !card.hidden) {
      e.preventDefault()
      e.stopImmediatePropagation()
      reset()
      return
    }
    if (e.target.matches('input:not([type=range]),select,textarea,[contenteditable]')) return
    if (e.key.toLowerCase() === 'q') {
      e.preventDefault()
      quick()
    } else if (e.key.toLowerCase() === 'v' && listener) {
      e.preventDefault()
      listen()
    } else if (e.key === '?') {
      e.preventDefault()
      open()
      field.focus()
    }
  }
  window.addEventListener('keydown', keydown, true)
  window.addEventListener('pagehide', reset)
  return {
    update,
    reset,
    quick,
    get answer() {
      return answer
    },
    dispose() {
      disposed = true
      cancel(false)
      window.removeEventListener('keydown', keydown, true)
      window.removeEventListener('pagehide', reset)
      dock.remove()
    },
  }
}
