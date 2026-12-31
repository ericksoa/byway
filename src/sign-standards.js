// Every ISO 3166-1 assignment and XK is explicit. These are rendering
// conventions, not claims that a specific sign exists. See docs/route-shields.md.
const blue = '#15498c',
  green = '#006a4e'
const base = {
  family: 'unassigned',
  board: blue,
  stop: 'STOP',
  stopShape: 'octagon',
  yieldText: '',
  exit: '',
  to: '',
  warning: 'triangle',
  warningColor: '#fffef6',
  speed: 'ring',
  unit: 'km/h',
  miles: false,
  left: false,
}
const standards = new Map()
function family(label, ids, options = {}) {
  for (const code of ids.split(' ')) {
    if (standards.has(code)) throw Error('Duplicate signing region ' + code)
    standards.set(code, { ...base, family: label, ...options, country: code.toLowerCase() })
  }
}
function set(ids, options) {
  for (const code of ids.split(' ')) {
    if (!standards.has(code)) throw Error('Unknown signing region ' + code)
    Object.assign(standards.get(code), options)
  }
}
const diamond = { warning: 'diamond', warningColor: '#ffcc12' }
const yellow = { warningColor: '#ffda24' }
const imperial = { unit: 'mph', miles: true }
const us = {
  board: green,
  ...diamond,
  ...imperial,
  speed: 'us',
  yieldText: 'YIELD',
  exit: 'EXIT',
  to: 'TO',
}
const spanish = {
  board: green,
  ...diamond,
  stop: 'PARE',
  yieldText: 'CEDA EL PASO',
  exit: 'SALIDA',
  to: 'A',
}

family('MUTCD', 'US GU MP AS VI UM', us)
family('Puerto Rico', 'PR', { ...us, ...spanish, miles: false, speed: 'pr' })
family('Canada', 'CA', { ...diamond, board: green, speed: 'maximum', exit: 'EXIT', to: 'TO' })
family('Mexico SICT', 'MX', { ...spanish, stop: 'ALTO', speed: 'mx' })
family('Central America', 'CR GT HN NI SV', { ...spanish, stop: 'ALTO' })
family('Latin America', 'AR BO CL CO DO EC PA PE PY UY VE', spanish)
family('Cuba', 'CU', { ...spanish, stopShape: 'roundYield' })
family('Brazil', 'BR', {
  board: green,
  ...diamond,
  stop: 'PARE',
  exit: 'SAÍDA',
  to: 'PARA',
  speed: 'metricRing',
})
family('Caribbean', 'AG AI BB BM BS BZ DM GD GY JM KN KY LC MS TC TT VC VG', {
  board: green,
  ...diamond,
  exit: 'EXIT',
})
family('Caribbean Dutch', 'AW BQ CW SX SR')
family('Caribbean French', 'HT', { board: green, stop: 'ARRÊT', exit: 'SORTIE' })
family('French overseas', 'BL GF GP MF MQ NC PF PM RE TF WF YT', { exit: 'SORTIE' })
family('British overseas', 'FK GI GS IO PN SH', { exit: 'EXIT' })

family('British', 'GB GG IM JE', { ...imperial, left: true, exit: '', yieldText: 'GIVE WAY' })
family('Irish', 'IE', { ...diamond, left: true, speed: 'metricRing', exit: 'EXIT' })
family('Northern Europe', 'AX DK EE FI FO GL IS LT LV NO SE SJ')
family('Western Europe', 'AT BE CH DE FR LI LU MC NL')
family('Southern Europe', 'AD AL BA ES GR HR IT ME MK MT PT RS SI SM VA XK')
family('Eastern Europe', 'BG BY CZ HU MD PL RO RU SK UA')
family('Caucasus and Central Asia', 'AM AZ GE KG KZ TJ TM UZ')
family('Eastern Mediterranean', 'CY TR')

family('Gulf and North Africa', 'AE BH DZ EG EH IQ JO KW LY MA OM QA SA SD SY TN YE', {
  stop: 'قف',
  exit: 'مخرج',
})
family('Levant', 'LB IL PS')
family('Persian', 'AF IR', { stop: 'ایست', exit: 'خروج' })
family('South Asia', 'BD BT IN LK MV NP PK', { board: green })
family('Japan', 'JP', {
  ...diamond,
  board: green,
  stop: '止まれ\nSTOP',
  stopShape: 'triangle',
  exit: '出口',
  left: true,
})
family('Taiwan', 'TW', { board: green, stop: '停', exit: '出口', warningColor: '#fffef6' })
family('China', 'CN', { board: green, stop: '停', exit: '出口', ...yellow })
family('Hong Kong', 'HK', { left: true, stop: '停\nSTOP', exit: '出口' })
family('Macao', 'MO', { left: true, exit: '出口' })
family('Korea', 'KR KP', { board: green, stop: '정지\nSTOP', exit: '출구', ...yellow })
family('Mongolia', 'MN', { stop: 'ЗОГС' })
family('Southeast Asia', 'BN ID KH LA MY PH TH', { board: green, ...diamond })
family('Singapore', 'SG', { board: green, left: true, exit: 'EXIT' })
family('Indochina', 'MM TL VN')

family('Southern Africa', 'BW LS NA SZ ZA MW MZ TZ ZM ZW', { left: true, exit: 'EXIT' })
family('East Africa', 'BI DJ ER ET KE KM MG MU RW SC SO SS UG')
family('Central Africa', 'AO CD CF CG CM GA GQ ST TD')
family('West Africa', 'BF BJ CI CV GH GM GN GW LR ML MR NE NG SL SN TG')
family('Australasia', 'AU CC CX NF NZ', {
  board: green,
  ...diamond,
  left: true,
  exit: 'EXIT',
  yieldText: 'GIVE WAY',
})
family('Pacific islands', 'CK FJ KI NR NU PG SB TK TO TV VU WS', {
  board: green,
  ...diamond,
  exit: 'EXIT',
})
family('Micronesia', 'FM MH PW', { ...us })
// Explicit neutral assignments for territories without a public motorway network.
family('No public motorway', 'AQ BV HM')

set(
  'AG AI BB BM BS DM GD GY JM KN KY LC MS TC TT VC VG SR FK GS IO PN SH CY MT BD BT IN LK MV NP PK BN ID MY TH KE MU SC UG CK FJ KI NR NU PG SB TK TO TV WS VI',
  { left: true },
)
set('AI BS KY MS TC VG SH', { ...imperial })
set('LR', { ...us })
set('CL', { board: blue })
set('CO EC PA PE', { speed: 'metricRing' })
set('DK FI LT SE CH LI AL BA BG CZ GR HR IT ME MK RS SI SM VA RO SK RU TR CY KZ UZ', { board: green })
set('AX FI GR IS PL SE MK BY', { ...yellow })
set('AT DE CH LI', { exit: 'Ausfahrt' })
set('NL', { exit: 'Uit' })
set('FR MC LU', { exit: 'Sortie' })
set('IT SM VA', { exit: 'Uscita' })
set('ES', { exit: 'Salida' })
set('PT AO ST CV GW TL', { exit: 'Saída' })
set('AD', { exit: 'Sortida' })
set('PL', { exit: 'Zjazd' })
set('CZ', { exit: 'Výjezd' })
set('SK', { exit: 'Výjazd' })
set('RO MD', { exit: 'Ieșire' })
set('GR CY', { exit: 'Έξοδος' })
set('BA HR ME', { exit: 'Izlaz' })
set('SI', { exit: 'Izvoz' })
set('RS', { exit: 'Излаз' })
set('MK', { exit: 'Излез' })
set('RU BY KZ KG TJ UZ', { exit: 'Съезд' })
set('UA', { exit: 'З’їзд' })
set('AM', { stop: 'ԿԱՆԳ\nSTOP', exit: 'Ելք' })
set('AZ', { exit: 'Çıxış' })
set('TR', { stop: 'DUR', exit: 'Çıkış' })
set('IL PS', { stopShape: 'hand', stop: '' })
set('IL', { exit: 'יציאה' })
set('PS', { exit: 'مخرج' })
set('AE BH JO KW OM QA SA', { stop: 'قف\nSTOP' })
set('PK', { stopShape: 'roundHand', stop: '' })
set('BD NP', { stop: '' })
set('ET', { stop: 'ቁም\nSTOP' })
set('KP', { stop: '섯' })
set('BN MY', { stop: 'BERHENTI', exit: 'KELUAR' })
set('ID', { exit: 'KELUAR' })
set('KH', { stop: 'ឈប់' })
set('LA', { stop: 'ຢຸດ' })
set('TH', { stop: 'หยุด', exit: 'ทางออก' })
set('MM', { stop: 'ရပ်' })
set('VN', { exit: 'Lối ra', ...yellow })
set('PH', { warning: 'triangle', warningColor: '#fffef6', exit: 'EXIT' })
set('VU', { stopShape: 'circle' })
set('NG', { stopInk: '#ffdc27' })
set('MR', { stop: 'قف' })
set('GQ', { exit: 'Salida' })
set('BJ BF BI CF CG CI CM CD DJ GA GN KM MG ML NE RW SN TD TG', { exit: 'Sortie' })
set('AU IE GB GG IM JE NZ IN PK LK BD ZA ZW SG JM BZ NG KE GH TZ UG PG MW NA BW TT', { to: 'TO' })

const quebec = { ...standards.get('CA'), stop: 'ARRÊT', exit: 'SORTIE', to: 'VERS', speed: 'quebec' }
export const signCountries = Object.freeze([...standards.keys()].sort())
export function signStandard(site = {}) {
  const code = String(typeof site === 'string' ? site : site.region || site.country || '').toUpperCase()
  if (code === 'CA-QC') return quebec
  const country = code.split('-')[0]
  return (
    standards.get(country) || (!country && site.international === false ? standards.get('US') : base)
  )
}
