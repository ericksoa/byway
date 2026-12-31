// NOM-001-SCT-2-2016, private automobiles. The first two letters in a
// state's range span AAA…AAZ, ABA…ABZ, etc. I, Ñ, O and Q are excluded.
// Special border, fleet and demo series are separate and omitted here.
const alphabet = 'ABCDEFGHJKLMNPRSTUVWXYZ'
const series = {
  AGU: ['Aguascalientes', 'AA', 'AF'],
  BCN: ['Baja California', 'AG', 'CY'],
  BCS: ['Baja California Sur', 'CZ', 'DE'],
  CAM: ['Campeche', 'DF', 'DK'],
  CHP: ['Chiapas', 'DL', 'DS'],
  CHH: ['Chihuahua', 'DT', 'ET'],
  COA: ['Coahuila', 'EU', 'FP'],
  COL: ['Colima', 'FR', 'FW'],
  DUR: ['Durango', 'FX', 'GF'],
  GUA: ['Guanajuato', 'GG', 'GY'],
  GRO: ['Guerrero', 'GZ', 'HF'],
  HID: ['Hidalgo', 'HG', 'HR'],
  JAL: ['Jalisco', 'HS', 'LF'],
  MEX: ['Estado de México', 'LG', 'PE'],
  MIC: ['Michoacán', 'PF', 'PU'],
  MOR: ['Morelos', 'PV', 'RD'],
  NAY: ['Nayarit', 'RE', 'RJ'],
  NLE: ['Nuevo León', 'RK', 'TG'],
  OAX: ['Oaxaca', 'TH', 'TM'],
  PUE: ['Puebla', 'TN', 'UJ'],
  QUE: ['Querétaro', 'UK', 'UP'],
  ROO: ['Quintana Roo', 'UR', 'UV'],
  SLP: ['San Luis Potosí', 'UW', 'VE'],
  SIN: ['Sinaloa', 'VF', 'VS'],
  SON: ['Sonora', 'VT', 'WK'],
  TAB: ['Tabasco', 'WL', 'WW'],
  TAM: ['Tamaulipas', 'WX', 'XS'],
  TLA: ['Tlaxcala', 'XT', 'XX'],
  VER: ['Veracruz', 'XY', 'YV'],
  YUC: ['Yucatán', 'YW', 'ZC'],
  ZAC: ['Zacatecas', 'ZD', 'ZH'],
}
const n = alphabet.length
const index = (s) => alphabet.indexOf(s[0]) * n + alphabet.indexOf(s[1])
export function mexicanPlate(region, seed) {
  let value = seed >>> 0
  function pick(count) {
    const out = value % count
    value = Math.floor(value / count)
    return out
  }
  const letter = () => alphabet[pick(n)]
  const number = (places) => String(1 + pick(10 ** places - 1)).padStart(places, '0')
  const city = region === 'MX-CMX'
  const state = series[region.slice(3)]
  let title = 'México',
    serial
  if (city) {
    title = 'Ciudad de México'
    serial = letter() + number(2) + '-' + letter() + letter() + letter()
  } else if (state) {
    const [name, start, end] = state
    title = name
    const prefix = index(start) + pick(index(end) - index(start) + 1)
    serial =
      alphabet[Math.floor(prefix / n)] +
      alphabet[prefix % n] +
      letter() +
      '-' +
      number(3) +
      '-' +
      letter()
  } else serial = 'BW-' + number(3)
  return { id: region, title, serial, width: 0.3, height: 0.15, front: true, mexico: true }
}

export function drawMexicanPlate(g, text, { id, title, serial }, front) {
  const accent =
    {
      'MX-CMX': '#78233f',
      'MX-BCN': '#65313f',
      'MX-JAL': '#17599c',
      'MX-MEX': '#713844',
      'MX-NLE': '#da7224',
      'MX-ROO': '#167b83',
      'MX-YUC': '#117343',
    }[id] || '#186658'
  // Simple simulated bands rather than reproductions of government emblems.
  g.fillStyle = accent
  g.fillRect(10, 9, 492, 8)
  g.fillRect(10, 202, 492, 6)
  text(front ? 'F' : 'T', 37, 55, 36, 42, front ? '#216183' : '#a02a2d')
  text(title.toUpperCase(), 256, 54, 34, 300, accent)
  text(serial, 256, 182, 128, 455, '#101313', 'bold', 'monospace')
  text('MÉXICO', 256, 237, 27, 156, accent)
}
