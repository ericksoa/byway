// A crossing chooses one fictional, repeatable line. Location names always
// come from the same trusted regions and municipal catalogs as the renderer.
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { welcomeName } from '../src/crossings.js'
import { regionAt } from '../src/regions.js'
import atlas from '../public/cities/catalog.json' with { type: 'json' }

let cities
function municipality(region, name) {
  if (!cities) {
    const file = new URL('../public/signs/cities/boundaries.json.gz', import.meta.url)
    const ids = new Set(JSON.parse(gunzipSync(readFileSync(file))).rows.map((r) => r.id))
    cities = new Map()
    for (const city of atlas.places) {
      if (!ids.has(city.id)) continue
      const [lat, lon] = city.center
      const code = regionAt(lon, lat)
      if (!code || !city.id.startsWith(code.split('-')[0].toLowerCase() + '/')) continue
      const key = code + '/' + city.name
      cities.set(key, cities.has(key) ? null : city)
    }
  }
  if (typeof name !== 'string' || !welcomeName(region, 'country')) return
  const country = region.split('-')[0]
  const key = ['US', 'CA', 'MX'].includes(country) ? region : country
  return cities.get(key + '/' + name)
}

function invalid() {
  throw Object.assign(Error('Unknown crossing.'), { statusCode: 400 })
}
function trusted(event) {
  const { region, country, kind, name, at } = event || {}
  if (
    !['country', 'state', 'city'].includes(kind) ||
    typeof region !== 'string' ||
    country !== region.split('-')[0] ||
    (at !== undefined && (!Number.isFinite(at) || at < 0))
  )
    invalid()
  if (kind === 'city') {
    const city = municipality(region, name)
    if (!city) invalid()
    return { name: city.name, key: 'city:' + city.id }
  }
  const resolved = welcomeName(region, kind)
  if (!resolved || (name !== undefined && name !== resolved)) invalid()
  return { name: resolved, key: kind + ':' + (kind === 'country' ? country : region) }
}
export const welcomeKey = (event) => trusted(event).key

// Humor is about the cast. No current conditions, driving directions,
// restaurant recommendations or historical claims come from this script.
const lines = {
  'country:MX': [
    'deez',
    'Holy shit, we’re in Mexico. Harold, that one-ten is kilometers. Take your foot off the gas before we meet the whole police department.',
  ],
  'country:CA': [
    'harold',
    'Canada, friend. Deez just asked how much a kilometer costs in American. I told him the first one’s free.',
  ],
  'country:US': [
    'deez',
    'We’re in the United States. Harold, our speed went down and our soda went up to a gallon. I missed this place.',
  ],
  'country:GB': [
    'harold',
    'United Kingdom. Deez just saluted the roundabout. Third time past it. They’re getting to know us.',
  ],
  'country:IE': [
    'amanda',
    'Ireland. I brought twelve shades of green, and the first hedge has already filed a complaint.',
  ],
  'country:FR': [
    'deez',
    'France. I’ve been rehearsing my French for six hours. Watch me point at a pastry.',
  ],
  'country:DE': [
    'harold',
    'Germany. Deez asked how fast this thing goes. I said, on the record, a perfectly reasonable speed.',
  ],
  'country:IT': [
    'deez',
    'Italy. I’ve got a fork in my shirt pocket like a man who might get paged into surgery.',
  ],
  'country:ES': [
    'amanda',
    'Spain. Deez has already scheduled a little snack between lunch and the little snack after lunch.',
  ],
  'country:PT': [
    'deez',
    'Portugal. Harold, if a custard tart gets on this seat, that’s between me and the upholstery.',
  ],
  'country:CH': [
    'amanda',
    'Switzerland. My ex promised me a mountain view. It erupted. I’m hoping for a quieter weekend.',
  ],
  'country:NL': [
    'harold',
    'The Netherlands. Deez, stop trying to count bicycles. You’ve used up both hands and we need one for the map.',
  ],
  'country:JP': [
    'deez',
    'Japan. I left room in the suitcase for souvenirs. So far it’s all convenience store sandwiches.',
  ],
  'country:AU': [
    'amanda',
    'Australia. I promised myself I’d paint the whole thing. I’m going to need a wider brush.',
  ],
  'country:NZ': [
    'harold',
    'New Zealand. Amanda’s packed a canvas for every hill. We may need a second truck.',
  ],
  'country:BR': [
    'deez',
    'Brazil. I’m going to ask for a little coffee. Harold, that means the first of several.',
  ],
  'country:AR': [
    'deez',
    'Argentina. I told Harold I’d share the empanadas. I didn’t specify which Harold.',
  ],
  'country:BE': [
    'deez',
    'Belgium. I’m here to settle the waffle question. It may take a few dozen witnesses.',
  ],
  'country:IS': ['amanda', 'Iceland. If my ex calls, tell him I’m seeing other volcanoes.'],
  'state:US-CA': [
    'deez',
    'California. My family grows pistachios here. If anyone asks, I’m still out getting ice.',
  ],
  'state:US-OR': [
    'amanda',
    'Oh hell yes, Oregon! I brought watercolors. If I run out of water, Harold, just crack a window.',
  ],
  'state:US-WA': [
    'harold',
    'Washington State. I used to haul apples up here. Today I’m hauling two people who argue about pie.',
  ],
  'state:US-NV': [
    'harold',
    'Nevada. I’ve put five bucks on Deez making it to the next town without eating. Terrible bet.',
  ],
  'state:US-AZ': [
    'amanda',
    'Arizona. I brought burnt sienna, raw sienna, and a man who thinks they’re two kinds of hot sauce.',
  ],
  'state:US-TX': [
    'deez',
    'Texas. We can stop for brisket. I’ve cleared the afternoon, and most of tomorrow.',
  ],
  'state:US-NY': [
    'deez',
    'New York. I’m about to say something controversial about bagels. Harold, lock the doors.',
  ],
  'state:US-NJ': [
    'harold',
    'New Jersey. Deez is rehearsing his diner order. We’ve cut it down to two pages.',
  ],
  'state:US-FL': [
    'amanda',
    'Florida. I used to plan beach weddings. You could always tell who picked the date. It was never the florist.',
  ],
  'state:CA-BC': [
    'amanda',
    'British Columbia. I’ve got a fresh canvas and a terrible feeling I’m going to run out of blue.',
  ],
  'state:CA-QC': [
    'deez',
    'Quebec. I’ve learned how to order poutine in French. The hard part is admitting it’s my second one.',
  ],
  'state:MX-BCN': [
    'deez',
    'Baja California. I’ll have one fish taco, just to get the negotiations started.',
  ],
  'state:MX-JAL': [
    'deez',
    'Jalisco. If anyone needs me, I’ll be trying to eat a torta ahogada without redecorating my shirt.',
  ],
  'city:us/san-francisco': [
    'amanda',
    'San Francisco. I once planned a wedding on a hill here. The bouquet went three blocks.',
  ],
  'city:us/oakland': [
    'harold',
    'Oakland! Deez, those cranes are for shipping containers. How big a damn burrito did you order?',
  ],
  'city:us/daly-city': [
    'amanda',
    'Daly City. I packed a whole tube of pearl gray for the fog. Harold calls that a weather forecast.',
  ],
  'city:us/san-mateo': [
    'deez',
    'San Mateo. I said we’d split a burrito. Harold brought a tape measure.',
  ],
  'city:us/redwood-city': [
    'harold',
    'Redwood City. Amanda wants a tree that’ll fit in her sketchbook. I told her to stand farther back.',
  ],
  'city:us/seattle': ['deez', 'Seattle. We’ve got enough coffee in here to qualify for a carpool lane.'],
  'city:us/bellevue': [
    'amanda',
    'Bellevue. A name like that puts an awful lot of pressure on the view.',
  ],
  'city:us/new-york': [
    'harold',
    'New York City. I’ve backed a forty-eight-foot trailer into tighter spots. I just can’t remember where.',
  ],
  'city:us/chicago': ['deez', 'Chicago. If you put ketchup on that hot dog, you’re walking back alone.'],
  'city:us/los-angeles': [
    'amanda',
    'Los Angeles. Harold’s been discovered. A parking attendant wants to know what he’s doing here.',
  ],
  'city:ca/vancouver': [
    'amanda',
    'Vancouver. I tried to choose between painting mountains and water. Gorgeous place to be indecisive.',
  ],
  'city:mx/mexico-city': [
    'deez',
    'Mexico City. I’ve got a list of taco stands longer than the receipt for this rental car.',
  ],
}
const general = [
  [
    'deez',
    'We made it to @. Who put my emergency sandwich in the glove box without telling the emergency?',
  ],
  [
    'amanda',
    '@. Give me a second to take it in. The last time I blinked, Deez picked the color scheme.',
  ],
  [
    'harold',
    'Welcome to @, friend. That noise is the snack bag. We’ve had a loose nut in the passenger seat for miles.',
  ],
  ['deez', '@. I asked for a local recommendation and Harold handed me a parking map.'],
  ['amanda', 'We’re in @. I’d love to frame this view, if somebody would move his enormous travel mug.'],
  ['harold', '@, friend. We’re right on schedule. It helps that I stopped showing them the schedule.'],
  ['deez', 'Hello, @. I’m looking for a place with three tables and a line around the block.'],
  ['amanda', '@. I used to plan destination weddings. This time I get to enjoy the destination.'],
  [
    'harold',
    'That’s @. Amanda’s drawing the skyline. Deez is drawing a diagram of the sandwich he wants.',
  ],
  ['deez', 'We’re in @. My stomach just turned the radio down to see better.'],
  [
    'amanda',
    '@. I’m calling this painting, Two Men Arguing Over Where to Eat. It’s part of a very long series.',
  ],
  ['harold', '@. Look at that. Three people, two wrong turns, one car, and we’re still speaking.'],
]
export function welcomeScript(event) {
  // Only this fixed line can enter the existing interruptible cast queue.
  if (event?.kind === 'vehicle' && event.id === 'torino-74')
    return {
      speaker: 'deez',
      text: 'Holy shit, Troutdale! A white seventy-four Gran Torino! The guy who built Byway drove one of these in high school. Harold, the front bumper just got to class. We’ve got another five minutes.',
    }
  const { key, name } = trusted(event)
  const hash = Array.from(key).reduce((n, ch) => (Math.imul(n, 31) + ch.charCodeAt(0)) >>> 0, 0)
  const [speaker, text] = lines[key] ?? general[hash % general.length]
  return { speaker, text: text.replace('@', () => name) }
}
export function welcomeLine(event, ensemble) {
  return ensemble.authorize(welcomeScript(event))
}
