import cast from '../data/cast.json' with { type: 'json' }

// An opaque handle belongs to this tab only. Never put it in a link,
// saved settings or a request for an audio file on a different origin.
let active
export const hasCustomCast = () => !!active

export async function castRequest(url, options) {
  if (!active || !['/api/voice', '/api/ask', '/api/crew', '/api/welcome'].includes(url)) {
    return fetch(url, options)
  }
  const session = active
  const response = await fetch(url, {
    ...options,
    redirect: 'error',
    headers: { ...options.headers, 'X-Byway-Cast': session.token },
  })
  if (response.status === 410 && active === session) {
    active = undefined
    window.dispatchEvent(new Event('byway-cast-expired'))
  }
  return response
}

async function setup(action, data, token, signal) {
  const response = await fetch('/api/cast/' + action, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token && { 'X-Byway-Cast': token }) },
    body: JSON.stringify(data),
    redirect: 'error',
    signal,
    keepalive: action === 'disconnect',
  })
  if (!response.ok) {
    const { error } = await response.json()
    throw Object.assign(Error(error || 'Couldn’t load voices.'), { status: response.status })
  }
  return action === 'preview' ? response.blob() : response.json()
}

function release(session) {
  if (session) void setup('disconnect', {}, session.token).catch(() => {})
}
if (typeof window !== 'undefined')
  window.addEventListener('pagehide', (e) => {
    if (!e.persisted) release(active)
  })

const specialties = {
  deez: 'Food & culture',
  amanda: 'Landscapes',
  harold: 'History & trade',
  guest_peacock: 'Guest',
}

export function castPicker({ modal, content, el, btn, onChange }) {
  let session = active
  const lifecycle = new AbortController()
  const { signal } = lifecycle
  const status = el('p', '')
  status.className = 'castMessage'
  status.setAttribute('role', 'status')
  let sample
  function stop() {
    if (!sample) return
    sample.controller.abort()
    if (sample.audio) {
      sample.audio.pause()
      URL.revokeObjectURL(sample.audio.src)
    }
    sample.button.textContent = 'Listen'
    sample = undefined
  }
  modal.addEventListener(
    'close',
    () => {
      lifecycle.abort()
      stop()
      if (session !== active) release(session)
    },
    { once: true },
  )

  function connect() {
    const copy = el(
      'p',
      'The original recordings are included. To make your own crew, connect an ElevenLabs key with Voices read access and Text to Speech.',
    )
    const link = el('a', 'Get an ElevenLabs API key ↗')
    link.href = 'https://elevenlabs.io/app/developers/api-keys'
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
    const label = el('label', 'ElevenLabs API key')
    label.className = 'castField'
    const field = el('input', '')
    field.type = 'password'
    field.autocomplete = 'off'
    field.spellcheck = false
    field.maxLength = 512
    field.placeholder = 'Paste your key here'
    label.append(field)
    const submit = btn(
      'Find my voices',
      async () => {
        if (!field.value.trim() || submit.disabled) return
        const pending = setup('connect', { apiKey: field.value.trim() }, undefined, signal)
        field.value = ''
        field.disabled = true
        submit.disabled = true
        status.textContent = 'Looking up voices…'
        try {
          const result = await pending
          if (signal.aborted) {
            release(result)
            return
          }
          session = result
          status.textContent = ''
          choose()
        } catch (error) {
          if (signal.aborted) return
          field.disabled = false
          status.textContent = error.message
          field.focus()
        }
      },
      'go',
    )
    submit.disabled = true
    field.oninput = () => {
      submit.disabled = !field.value.trim()
    }
    field.onkeydown = (e) => {
      if (e.key === 'Enter') submit.click()
    }
    content.replaceChildren(
      copy,
      link,
      label,
      el(
        'p',
        'Keep the key out of chat. Byway holds it in memory for this tab and sends it only to ElevenLabs. Looking up voices uses no speech credits.',
      ),
      status,
      submit,
    )
    field.focus()
  }
  function choose() {
    content.replaceChildren(
      el('p', 'Choose a voice for each character. Listen plays a sample from ElevenLabs.'),
    )
    const choices = { ...session.choices }
    for (const [id, person] of Object.entries(cast)) {
      const row = el('div', '')
      row.className = 'voiceRole'
      const label = el('label', '')
      const who = el('strong', person.name)
      who.dataset.speaker = id
      label.append(who, el('small', specialties[id]))
      const select = el('select', '')
      select.id = 'voice-' + id
      label.htmlFor = select.id
      session.voices.forEach((v, i) => select.add(new Option(v.name, String(i))))
      select.value = String(choices[id])
      const listen = btn(
        'Listen',
        async () => {
          const previous = sample?.button
          stop()
          if (previous === listen) return
          status.textContent = ''
          const controller = new AbortController()
          const item = (sample = { button: listen, controller })
          listen.textContent = 'Stop'
          try {
            const blob = await setup('preview', { index: choices[id] }, session.token, controller.signal)
            if (sample !== item) return
            const audio = (item.audio = new Audio(URL.createObjectURL(blob)))
            audio.onended = () => {
              if (sample === item) stop()
            }
            await audio.play()
          } catch {
            if (sample !== item) return
            stop()
            status.textContent = 'No sample available. You can still select this voice.'
          }
        },
        'listenVoice',
      )
      listen.setAttribute('aria-label', 'Listen to ' + person.short + '’s voice')
      select.onchange = () => {
        stop()
        choices[id] = Number(select.value)
        listen.disabled = !session.voices[choices[id]].preview
        listen.textContent = listen.disabled ? 'No clip' : 'Listen'
      }
      select.onchange()
      row.append(label, select, listen)
      content.append(row)
    }
    const submit = btn(
      'Use these voices',
      async () => {
        stop()
        submit.disabled = disconnect.disabled = true
        try {
          const saved = await setup('apply', { choices }, session.token, signal)
          if (signal.aborted) return
          session.choices = saved.choices
          active = session
          onChange(true)
          modal.close()
        } catch (error) {
          if (signal.aborted) return
          status.textContent = error.message
          if (error.status === 410) {
            active = session = undefined
            onChange(false)
            connect()
            return
          }
          submit.disabled = disconnect.disabled = false
        }
      },
      'go',
    )
    const disconnect = btn(
      'Disconnect ElevenLabs',
      () => {
        release(session)
        active = session = undefined
        onChange(false)
        modal.close()
      },
      'castDisconnect',
    )
    content.append(
      el(
        'p',
        'This tab will use ElevenLabs credits for new takes, including the crew’s recorded lines. Audio is cached locally. Disconnect here or refresh to return to the original cast.',
      ),
      status,
      submit,
      disconnect,
    )
  }
  if (session) choose()
  else connect()
}
