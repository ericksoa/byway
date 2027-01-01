const allowed = new Set(
  'access advertising amenity backrest barrier bicycle_parking bollard bridge colour crossing cycleway destination direction distance driving_side emergency exit_to fire_hydrant footway height highway hiking hov indoor information junction lamp lamp_mount lamp_type lane_markings lanes layer level lit location man_made markings maxheight maxspeed motor_vehicle motorcar name network oneway parking railway ref reversible service sidewalk stop surface traffic_sign traffic_signals tunnel turn vehicle width'.split(
    ' ',
  ),
)
export const sign =
  /^(motorway_junction|traffic_signals|stop|give_way|crossing|street_lamp|milestone|rest_area|services|service_area|destination_sign|gantry)$/
export const omit =
  /^(path|footway|cycleway|pedestrian|steps|bridleway|track|construction|proposed|corridor|platform)$/
export const tagsOf = (t) =>
  Object.fromEntries(
    Object.entries(t).filter(
      ([k, v]) =>
        allowed.has(k.split(':')[0]) &&
        typeof v === 'string' &&
        v.length < 512 &&
        !/[<>\p{Cc}]/u.test(v),
    ),
  )
