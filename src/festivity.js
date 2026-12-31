import accents from './flag-colors.json' with { type: 'json' }

// A shared, normalized stage above the nameplate. The handheld paper cuts
// unfold from their upper edge. A glint opens from the center instead.
const themes = {
  MX: ['papel sol', ['#ff498a', '#ffbd28', '#00c6ad', '#ad63ee', '#fd634b']],
  US: ['star', ['#e84043', '#fff5d9', '#4989de']],
  'US-CA': ['poppy', ['#ff9c00', '#ffbf23', '#ff7626']],
  'US-WA': ['fir', ['#1e796a', '#70cab4', '#176958']],
  'US-OR': ['fir', ['#256548', '#99d69e', '#49855f']],
  'US-NY': ['star', ['#1c62b5', '#ffd05e']],
  'US-TX': ['star', ['#2370bb', '#fffaf4', '#ed4545']],
  CA: ['maple', ['#da262e', '#ee5c2c', '#ffac29']],
  JP: ['sakura', ['#ff96ad', '#fff4ec', '#ffd4eb']],
  IE: ['shamrock', ['#1aad72', '#86d154', '#059973']],
  NL: ['tulip', ['#f95061', '#ffb23e', '#ff719c']],
  NZ: ['fern', ['#c6e1d7', '#ffffff', '#82b4a9']],
  AU: ['wattle', ['#ffd84d', '#ffb51e', '#ffe583']],
  PT: ['tile', ['#3086d8', '#fcfbe6', '#347eeb']],
  MA: ['tile', ['#0a988a', '#ffba53', '#1e67bc']],
  IN: ['marigold', ['#ff8823', '#ffd547', '#ff903d']],
  BR: ['kite', ['#00c085', '#ffd535', '#2986de']],
}
export function celebration({ country, region, kind }) {
  const [icons, colors] = themes[kind === 'country' ? country : region] ||
    themes[country] || ['pennant', accents[country]?.length ? accents[country] : ['#ffd480', '#fff6cd']]
  const motif = icons.split(' ')
  const hanging = ['pennant', 'papel'].includes(motif[0])
  const count = { country: 9, state: 5, city: 3 }[kind]
  const span = { country: 214, state: 142, city: 82 }[kind]
  const paper = []
  for (let i = 0; i < count; i++) {
    const u = (2 * i) / (count - 1) - 1
    const x = Math.round(u * span)
    const size = hanging ? Math.min(61, (span * 2) / (count - 1)) : Math.round(58 - 18 * Math.abs(u))
    paper.push({
      icon: motif[i % motif.length],
      color: colors[i % colors.length],
      x,
      y: hanging ? Math.round(34 - 29 * u * u) : Math.round(82 - size - 8 * (i % 2)),
      angle: hanging ? -14 * u : 20 * u,
      size,
      delay: 0.045 * Math.abs(i - (count - 1) / 2) + 0.075,
    })
  }
  // Small pieces of paper follow short ballistic arcs outside the text.
  const sparks = []
  const n = { country: 19, state: 10, city: 4 }[kind]
  for (const side of [-1, 1])
    for (let i = 0; i < n; i++) {
      const k = i + (side > 0 ? 7 : 0)
      sparks.push({
        side,
        glint: i % 4 === 0,
        color: i % 4 === 0 ? '#ffdc85' : colors[k % colors.length],
        x: 19 + ((k * 37) % 100),
        y: 36 + ((k * 43) % 93),
        angle: side * (205 + ((k * 31) % 440)),
        delay: 0.11 + ((k * 7) % 16) * 0.035,
        duration: 1.16 + (k % 5) * 0.18,
      })
    }
  return { paper, sparks, span: hanging ? span : 0 }
}
