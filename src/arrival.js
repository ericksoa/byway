import { celebration } from './festivity.js'
import { createCrossings } from './crossings.js'

// Browser and native both use travelled road distance. If the municipal
// index arrives late, evaluate only the stretch since the last seek.
export function arrivals(route, track, { parent, announce, send }) {
  let detector,
    anchor = 0,
    current = 0,
    closed = false,
    timer,
    card,
    active
  const priorities = { city: 1, state: 2, country: 3 }
  createCrossings(route, track)
    .then((reader) => {
      if (closed) return
      detector = reader
      reader.update(anchor, true)
      update(current)
    })
    .catch(() => {})
  function hide() {
    clearTimeout(timer)
    card?.remove()
    card = active = null
  }
  function update(at, seek = false) {
    current = at
    if (seek) {
      hide()
      anchor = at
    }
    const event = detector?.update(at, seek)
    if (!event || closed || priorities[event.kind] < priorities[active]) return
    hide()
    active = event.kind
    const duration = { city: 3200, state: 4000, country: 5200 }[active]
    if (send) send(event)
    if (parent) {
      card = document.createElement('div')
      card.setAttribute('role', 'status')
      card.className = 'arrival arrival-' + active
      const flag = document.createElement('img')
      flag.alt = ''
      flag.width = 160
      flag.height = 120
      flag.src = '/flags/' + event.country.toLowerCase() + '.svg'
      flag.onerror = () => {
        flag.onerror = null
        flag.src = '/flags/xx.svg'
      }
      const body = document.createElement('div')
      const label = document.createElement('small')
      label.textContent = 'Welcome to'
      const title = document.createElement('strong')
      title.textContent = event.name
      body.append(label, title)
      card.append(flag, body)
      decorate(card, event)
      parent.append(card)
      card.style.setProperty('--duration', duration + 'ms')
    }
    timer = setTimeout(hide, duration)
    announce(event)
  }
  return {
    update,
    dispose() {
      closed = true
      hide()
    },
  }
}

function decorate(card, event) {
  const { paper, sparks, span } = celebration(event)
  const art = document.createElement('div')
  art.setAttribute('aria-hidden', 'true')
  art.className = 'festoon'
  if (span) {
    const cord = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    cord.setAttribute('viewBox', '-280 0 560 100')
    const path = document.createElementNS(cord.namespaceURI, 'path')
    path.setAttribute('d', 'M' + (-span - 23) + ' 2 Q0 73 ' + (span + 23) + ' 2')
    path.setAttribute('stroke', '#ffedb5')
    path.setAttribute('stroke-width', '2.4')
    path.setAttribute('fill', 'none')
    cord.append(path)
    art.append(cord)
  }
  for (const p of paper) {
    const item = document.createElement('i')
    Object.assign(item.style, {
      left: 50 + (p.x - p.size / 2) / 5.6 + '%',
      top: p.y + '%',
      width: p.size / 5.6 + '%',
      rotate: p.angle + 'deg',
      backgroundColor: p.color,
      maskImage: 'url(/flags/art/' + p.icon + '.svg)',
      animationDelay: p.delay + 's',
    })
    art.append(item)
  }
  card.append(art)
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  for (const s of sparks) {
    const item = document.createElement('i')
    item.setAttribute('aria-hidden', 'true')
    item.className = 'spark' + (s.glint ? ' glint' : '')
    item.style.left = s.side < 0 ? '0' : '100%'
    item.style.backgroundColor = s.color
    const frames = Array.from({ length: 17 }, (_, i) => {
      const t = i / 16
      return {
        transform:
          'translate(' +
          (s.side * s.x * (2 * t - t * t)) / 34 +
          'em,' +
          ((4.8 * t * t - 3.95 * t) * s.y) / 41 +
          'em) rotate(' +
          s.angle * t +
          'deg) scale(' +
          (s.glint ? Math.sin(Math.PI * t) : 0.55 + Math.abs(Math.cos(t * 8)) * 0.58) +
          ')',
        opacity: Math.min(1, 8 * t, 3 * (1 - t)),
      }
    })
    card.append(item)
    item.animate(frames, { delay: s.delay * 1000, duration: s.duration * 1000, fill: 'both' }).onfinish =
      () => item.remove()
  }
}
