window.observations = [
  {
    place: 'Geary Street → I-80',
    title: 'One speed for very different roads',
    issue:
      'Both speedometers read 27 mph. On Geary the car exceeds the mapped 20 mph limit. On I-80 the same cruising speed persists on an open stretch marked 50 mph. The 3× setting only changes playback time.',
    fix: 'Set a target speed from the mapped limit, curves, nearby vehicles and stops. Ease into it before each change.',
    check:
      'Check the first 73 m at 1× and 3×. The car should stay within the 20 mph limit. On the open bridge it should accelerate when traffic permits.',
    kind: 'Motion',
    pair: [
      {
        id: 24,
        t: 1,
        m: 37.48,
        section: 0,
        file: 'frames/24.webp',
        lat: 37.787427,
        lon: -122.407847,
      },
      {
        id: 1688,
        t: 70.333,
        m: 2445.9,
        section: 8,
        file: 'frames/1688.webp',
        lat: 37.787151,
        lon: -122.389651,
      },
    ],
  },
  {
    place: 'Post Street and Folsom Street',
    title: 'The lights never change',
    issue:
      'These intersections are over a mile apart, but every forward signal on this run shows green. The signal model lights a fixed green lens. Drivers never have to brake for a red light.',
    fix: 'Give each intersection a simulated phase shared by all traffic and pedestrians. Use the simulation clock so replaying a scene gives the same result.',
    check:
      'Hold a camera at one junction for a full cycle. Verify red, amber and green, opposing movement and a car stopping behind the line.',
    kind: 'Motion',
    pair: [
      {
        id: 129,
        t: 5.375,
        m: 162.27,
        section: 0,
        file: 'frames/129.webp',
        lat: 37.78816,
        lon: -122.408406,
      },
      {
        id: 1270,
        t: 52.917,
        m: 1824.1,
        section: 6,
        file: 'frames/1270.webp',
        lat: 37.787415,
        lon: -122.39462,
      },
    ],
  },
  {
    place: 'Powell Street near Sutter',
    title: 'Cable-car rails run under a curb',
    issue:
      'The road contracts to a single lane. A raised sidewalk cuts across the rails and the crossing paint ends at a sharp diagonal. The map describes one vehicle lane here, but that does not establish the full paved width.',
    fix: 'Build the street cross section around the mapped tracks and curbs as well as the car lanes. Preserve restricted track space.',
    check:
      'Follow each rail through the junction. No raised curb should intersect the rail or the marked crossing. Check the opposite direction where drivable.',
    kind: 'Geometry',
    pair: [
      {
        id: 208,
        t: 8.667,
        m: 280.71,
        section: 0,
        file: 'frames/208.webp',
        lat: 37.789212,
        lon: -122.408613,
      },
      {
        id: 212,
        t: 8.833,
        m: 286.71,
        section: 0,
        file: 'frames/212.webp',
        lat: 37.789265,
        lon: -122.408605,
      },
    ],
  },
  {
    place: 'Powell Street · 300 m',
    title: 'Two pedestrians vanish',
    issue:
      'In adjacent frames, the walker on the left and the person beside the pole on the right vanish. The car advances only 1.5 m. This happens exactly at the first section boundary.',
    fix: 'Carry pedestrian identity, path, position and walking phase into the next section. Retire people only outside the camera view or behind real cover.',
    check:
      'Step through all nine boundaries. No visible pedestrian should vanish, jump or restart a walk without an occlusion.',
    kind: 'Continuity',
    pair: [
      {
        id: 220,
        t: 9.167,
        m: 298.7,
        section: 0,
        file: 'frames/220.webp',
        lat: 37.789371,
        lon: -122.408599,
      },
      {
        id: 221,
        t: 9.208,
        m: 300.2,
        section: 1,
        file: 'frames/221.webp',
        lat: 37.789384,
        lon: -122.408602,
      },
    ],
  },
  {
    place: 'Powell at Bush Street',
    title: 'The van pivots in place',
    issue:
      'The red van changes from a rear view to almost a side view over two frame intervals. That is a quarter of a second of simulated driving. The body swings around faster than the wheels could follow a turn.',
    fix: 'Give each vehicle a continuous turning path based on its wheelbase and steering limits. Slow it before the turn.',
    check:
      'Replay this corner and the Geary turn from the driver and overhead cameras. Wheels must follow a continuous arc with no sideways jump or curb strike.',
    kind: 'Motion',
    pair: [
      {
        id: 263,
        t: 10.958,
        m: 363.19,
        section: 1,
        file: 'frames/263.webp',
        lat: 37.789943,
        lon: -122.408716,
      },
      {
        id: 265,
        t: 11.042,
        m: 366.1,
        section: 1,
        file: 'frames/265.webp',
        lat: 37.789969,
        lon: -122.408721,
      },
    ],
  },
  {
    place: 'Bush Street · 900 m',
    title: 'The storefront changes in one frame',
    issue:
      'Watch the shopfronts on the left and the fascia on the right. A business sign appears on the right and the left window arrangement changes in one frame. The vehicle barely moves.',
    fix: 'Anchor the facade, window bays, tenant and sign by building identity across overlapping sections. Keep a stable frontage when richer data arrives late.',
    check:
      'Compare common visible storefronts on either side of 900 m and again on a second route. Names, openings and lighting should agree.',
    kind: 'Continuity',
    pair: [
      {
        id: 641,
        t: 26.708,
        m: 898.6,
        section: 2,
        file: 'frames/641.webp',
        lat: 37.790898,
        lon: -122.403036,
      },
      {
        id: 642,
        t: 26.75,
        m: 900.1,
        section: 3,
        file: 'frames/642.webp',
        lat: 37.7909,
        lon: -122.403019,
      },
    ],
  },
  {
    place: 'Bush Street · 1,200 m',
    title: 'The player restarts its clock',
    issue:
      'The control strip reappears with 0:00 elapsed and a new duration while the car is still in the same turn. The native player exposes each 300 m section as a new clip.',
    fix: 'Keep one control strip and a route-wide elapsed time and progress bar. Preserve its idle state when the renderer exchanges sections.',
    check:
      'Elapsed time must increase through all nine transitions. Hidden controls must stay hidden until the driver moves the pointer or requests them.',
    kind: 'Playback',
    pair: [
      {
        id: 843,
        t: 35.125,
        m: 1199.45,
        section: 3,
        file: 'frames/843.webp',
        lat: 37.791317,
        lon: -122.399659,
      },
      {
        id: 844,
        t: 35.167,
        m: 1200.47,
        section: 4,
        file: 'frames/844.webp',
        lat: 37.791321,
        lon: -122.399648,
      },
    ],
  },
  {
    place: '1st Street · 1,500 m',
    title: 'Tunnel lights switch on in one frame',
    issue:
      'The entrance looks like a cutout in a flat gray block. All the ceiling fixtures and sidewall illumination appear together before the car enters. The change lines up with the 1,500 m boundary.',
    fix: 'Extend the tunnel model and light list into the approach. Use the same fixture positions and surface materials through the handoff, with smooth camera exposure.',
    check:
      'Compare this pair at day and dusk. Fixtures should already be visible down the tunnel. The walls should brighten continuously as the vehicle approaches.',
    kind: 'Lighting',
    pair: [
      {
        id: 1053,
        t: 43.875,
        m: 1498.6,
        section: 4,
        file: 'frames/1053.webp',
        lat: 37.789496,
        lon: -122.397221,
      },
      {
        id: 1054,
        t: 43.917,
        m: 1500.1,
        section: 5,
        file: 'frames/1054.webp',
        lat: 37.789486,
        lon: -122.397209,
      },
    ],
  },
  {
    place: '1st Street approach to I-80',
    title: 'An elevated road hangs in the air',
    issue:
      'A wide black strip crosses the skyline. No supports, barriers or underside detail are visible across the span. As the car passes below, its edge ends against the bridge structure.',
    fix: 'Connect the deck to its approach with measured grade and span data. Build fascia, supports and underside lighting while respecting the roads below.',
    check:
      'Inspect from the ramp and an offset camera in daylight and dusk. The connection should read as a continuous supported structure with clearance underneath.',
    kind: 'Geometry',
    pair: [
      {
        id: 1440,
        t: 60,
        m: 2079.1,
        section: 6,
        file: 'frames/1440.webp',
        lat: 37.785671,
        lon: -122.392782,
      },
      {
        id: 1472,
        t: 61.333,
        m: 2124.77,
        section: 7,
        file: 'frames/1472.webp',
        lat: 37.785407,
        lon: -122.392398,
      },
    ],
  },
  {
    place: 'Bay Bridge entrance',
    title: 'The ramp suddenly becomes several lanes',
    issue:
      'The single-lane ramp opens into multiple lanes over about 16 m of travel. A guardrail stops and stripes fan out of the pavement without a convincing view of where the additional lanes came from.',
    fix: 'Join the ramp to the mapped mainline. Carry the neighboring deck, merging traffic, taper and painted separation through the entire approach.',
    check:
      'Trace each new stripe and adjacent vehicle upstream. The incoming lanes should already exist before the merge and no barrier should end in the travel path.',
    kind: 'Geometry',
    pair: [
      {
        id: 1484,
        t: 61.833,
        m: 2140.58,
        section: 7,
        file: 'frames/1484.webp',
        lat: 37.785388,
        lon: -122.392221,
      },
      {
        id: 1495,
        t: 62.292,
        m: 2156.48,
        section: 7,
        file: 'frames/1495.webp',
        lat: 37.785413,
        lon: -122.392044,
      },
    ],
  },
]
