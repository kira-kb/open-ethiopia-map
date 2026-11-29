-- ==============================================================================
-- Open Ethiopia Map - Unified National Vehicle Lua Profile for OSRM
-- Optimized for: Addis Ababa Expressways + Gondar Hills & Cobblestone (Chigign)
-- Supported Vehicles: Cars, Minibuses, Bajaj (Three-wheelers), Motorbikes
-- Memory Footprint: Fits in < 250MB RAM with Multi-Level Dijkstra (MLD)
-- ==============================================================================

api_version = 4

Set = require('lib/set')
Sequence = require('lib/sequence')
Handlers = require('lib/way_handlers')
local access = require('lib/access')
find_access_tag = access.find_access_tag
resolve_access = access.resolve_access
limit = require('lib/maxspeed').limit

function setup()
  return {
    properties = {
      max_speed_for_map_matching      = 120/3600, -- 120 km/h
      weight_name                     = 'duration',
      process_call_tagless_node       = false,
      u_turn_penalty                  = 20,
      continue_straight_at_waypoint   = true,
      use_turn_restrictions          = true,
      left_hand_driving               = false,
      traffic_signal_penalty          = 7,
      side_road_multiplier            = 0.8
    },

    default_mode              = mode.driving,
    default_speed             = 30,

    -- Speed calibrated for Ethiopian road hierarchy (km/h)
    speeds = Sequence {
      highway = {
        motorway        = 80,
        motorway_link   = 45,
        trunk           = 65,
        trunk_link      = 40,
        primary         = 45, -- Bole Road, Debre Zeit Rd, Gondar Highway
        primary_link    = 30,
        secondary       = 35,
        secondary_link  = 25,
        tertiary        = 28,
        tertiary_link   = 20,
        unclassified    = 22,
        residential     = 20, -- Neighborhood streets
        living_street   = 15, -- Narrow cobblestone alleys
        service         = 12, -- Compound driveways / gates
        track           = 12, -- Dirt tracks
      }
    },

    -- Surface speed penalties for Ethiopia (km/h)
    -- Widespread Chigign (cobblestone) and unpaved roads heavily penalize speed
    surface_speeds = {
      ["asphalt"]      = 45,
      ["paved"]        = 40,
      ["concrete"]     = 35,
      ["sett"]         = 18, -- Cobblestone (Chigign in Kebele 18, Arada, Jemo, Ayat)
      ["cobblestone"]  = 16,
      ["unpaved"]      = 12,
      ["compacted"]    = 14,
      ["dirt"]         = 10,
      ["gravel"]       = 12,
      ["ground"]       = 10,
      ["earth"]        = 10,
      ["sand"]         = 8,
      ["mud"]          = 6
    },

    -- Smoothness penalties
    smoothness_speeds = {
      ["good"]         = 40,
      ["intermediate"] = 25,
      ["bad"]          = 15,
      ["very_bad"]     = 10,
      ["horrible"]     = 6
    },

    -- Access values that explicitly allow public motorized traffic.
    access_tag_whitelist = Set {
      'yes', 'motorcar', 'motorcycle', 'motor_vehicle', 'vehicle', 'permissive', 'designated'
    },

    -- Never route through restricted/private compounds (airport service roads,
    -- gated facilities, emergency/agricultural roads, etc.).
    access_tag_blacklist = Set {
      'no', 'private', 'customers', 'delivery', 'destination', 'emergency',
      'agricultural', 'forestry', 'military', 'official', 'restricted',
      'permit', 'residents', 'psv', 'bus', 'taxi', 'foot', 'airport'
    },

    -- Used by lib/access.resolve_access() when values are semicolon-separated.
    restricted_access_tag_list = Set {},

    -- OSRM tag keys checked in priority order for way/node access.
    access_tags_hierarchy = Sequence {
      'motorcar', 'motor_vehicle', 'vehicle', 'access'
    },

    -- Service ways that are never routable for public routing. Parking aisles
    -- and terminal loops are the main source of "unnecessary" airport routes.
    service_tag_forbidden = Set {
      'airport', 'emergency_access', 'parking', 'parking_aisle',
      'drive-through', 'drive-thru', 'alley', 'private'
    },

    -- OSM maps Bole Airport's terminal, apron and parking loops as untagged
    -- highway=service ways, so access tags alone cannot identify them. These
    -- IDs are every service way touching the aerodrome boundary in the bundled
    -- Ethiopia extract; they keep public routing on the access road instead of
    -- sending drivers through airport-internal lanes. Regenerate this list if
    -- the bundled OSM extract is replaced with newer data.
    airport_service_way_blacklist = Set {
      27540286, 39270175, 39270176, 39270177, 39270180, 39270181,
      120776247, 120776250, 151483015, 151483019, 151483023, 151483025,
      151483027, 151483029, 151483030, 151483031, 151483033, 151483034,
      151483035, 151483036, 162964575, 162964577, 162964578, 162964579,
      162964582, 162964584, 162964586, 162964587, 162964588, 162964589,
      162964590, 162964594, 162964600, 162964604, 176976484, 176976486,
      176976488, 182898590, 182898597, 182898598, 182898605, 182898606,
      182898612, 182993374, 301306452, 301734126, 534455566, 534455567,
      534455568, 588328751, 588328752, 589159171, 589159174, 589163909,
      589163910, 589163911, 589163912, 589163913, 589163914, 589163915,
      589163916, 589163917, 589163918, 589163919, 589163920, 589163921,
      589163922, 589163923, 589163924, 589163925, 589163926, 589163927,
      589167231, 589167233, 589167236, 589167238, 589167240, 589167242,
      589167244, 589167246, 589167248, 589167250, 589167252, 589167254,
      589167256, 589167258, 589167260, 589167264, 589167265, 589167266,
      589167267, 589167268, 589167273, 589717706, 589717707, 589717708,
      589717709, 589718511, 589718512, 589718513, 589718514, 589718515,
      589718516, 589718519, 589718520, 589718522, 589718528, 589718530,
      589718531, 589718535, 589718537, 589718539, 589718541, 589718543,
      589718545, 589718547, 589718549, 589718551, 589718552, 589718554,
      589718556, 589718558, 589718559, 589718560, 589718561, 589718562,
      589718563, 589718564, 589718565, 589718566, 589718567, 589718568,
      589725916, 589725917, 589725918, 589725919, 589725920, 589725921,
      589725922, 589725923, 589725924, 589725925, 589729981, 589729982,
      589730340, 589730341, 589732548, 589732549, 589732550, 589805522,
      703149921, 703149923, 703149924, 703149925, 703149932, 703149934,
      703149935, 703149936, 703149938, 776409829, 776409830, 776409831,
      776409832, 776409833, 776409834, 776409835, 776409836, 776409838,
      776413411, 776443103, 776443105, 776443106, 776443107, 776443108,
      776443109, 776443111, 776443112, 776443113, 776443114, 776443115,
      776443116, 776443119, 776443120, 776443122, 776443123, 776443124,
      776443125, 776443126, 776443127, 776443128, 776443131, 776443133,
      776443135, 776443137, 776449466, 863283906, 863283909, 863283923,
      863283924, 1000484479, 1000484484, 1000484485, 1000484486, 1000484487,
      1000484488, 1000484489, 1000484490, 1000484491, 1000484492, 1000484493,
      1000484494, 1000484495, 1000484496, 1000484497, 1000484498, 1000484503,
      1000484504, 1000484505, 1000484506, 1000484507, 1000484508, 1000484510,
      1000484513, 1000484514, 1000484515, 1000484516, 1000484517, 1000484518,
      1000484519, 1000487657, 1000487658, 1008838964, 1203509482, 1203509483,
      1203509484, 1203509485, 1203509486, 1203509487, 1203509488, 1203509489,
      1203509491, 1203518819, 1222600586, 1238800911, 1244786151, 1244786152,
      1331152606, 1331152607, 1331152608, 1331152609, 1331152610, 1331152612,
      1331152613, 1331152614, 1418134515, 1418134516, 1418134517, 1418134518,
      1418134519, 1418134520, 1418134521, 1418134522, 1419150433, 1430472799,
      1430472800, 1430472801, 1430762570, 1430762571, 1430762572, 1430762573,
      1430762574, 1430762575, 1430762576, 1430762577, 1430762578, 1430762579,
      1430762580, 1430762581, 1442773672, 1490253596, 1502730523, 1502730526,
      1502730527, 1535238653, 1535238654
    },

    -- Barrier handling
    barrier_whitelist = Set {
      'toll_booth', 'border_control', 'gate', 'lift_gate'
    }
  }
end

function process_node(profile, node, result, relations)
  local barrier = node:get_value_by_key("barrier")
  local way_access = resolve_access(find_access_tag(node, profile.access_tags_hierarchy), profile)

  -- A gate/lift_gate tagged private is an illegal shortcut even though the
  -- barrier type itself is normally passable.
  if way_access and profile.access_tag_blacklist[way_access] then
    result.barrier = true
  end

  if barrier and not profile.barrier_whitelist[barrier] and way_access ~= 'yes' then
    result.barrier = true
  end

  local highway = node:get_value_by_key("highway")
  if highway == "traffic_signals" then
    result.traffic_lights = true
  end
end

function process_way(profile, way, result, relations)
  local data = {
    highway = way:get_value_by_key('highway')
  }

  if not data.highway then
    return
  end

  -- Exclude pedestrian stairs and footpaths from motorized vehicle routing
  if data.highway == 'steps' or data.highway == 'footway' or data.highway == 'path' or data.highway == 'pedestrian' or data.highway == 'cycleway' then
    return
  end

  -- Enforce access restrictions. The previous profile declared these sets but
  -- never applied them to ways, so airport/private service roads were routable.
  local access_value = resolve_access(find_access_tag(way, profile.access_tags_hierarchy), profile)
  if access_value and profile.access_tag_blacklist[access_value] then
    return
  end

  local service = way:get_value_by_key('service')
  if service and profile.service_tag_forbidden[service] then
    return
  end

  -- Bole Airport internal service lanes are untagged in OSM. Block them by
  -- way id so the route ends on the public airport access road.
  if data.highway == 'service' and profile.airport_service_way_blacklist[way:id()] then
    return
  end

  local speed = profile.speeds.highway[data.highway]
  if not speed then
    return
  end

  -- Surface speed calibration (Chigign / Cobblestone / Dirt)
  local surface = way:get_value_by_key('surface')
  if surface and profile.surface_speeds[surface] then
    local surf_speed = profile.surface_speeds[surface]
    if surf_speed < speed then
      speed = surf_speed
    end
  end

  -- Smoothness override
  local smoothness = way:get_value_by_key('smoothness')
  if smoothness and profile.smoothness_speeds[smoothness] then
    local smooth_speed = profile.smoothness_speeds[smoothness]
    if smooth_speed < speed then
      speed = smooth_speed
    end
  end

  -- One way detection
  local oneway = way:get_value_by_key('oneway')
  if oneway == 'yes' or oneway == '1' or oneway == 'true' then
    result.forward_mode = profile.default_mode
    result.backward_mode = mode.inaccessible
  elseif oneway == '-1' then
    result.forward_mode = mode.inaccessible
    result.backward_mode = profile.default_mode
  else
    result.forward_mode = profile.default_mode
    result.backward_mode = profile.default_mode
  end

  result.forward_speed = speed
  result.backward_speed = speed

  local name = way:get_value_by_key('name')
  local ref = way:get_value_by_key('ref')
  if name then
    result.name = name
  elseif ref then
    result.name = ref
  end
end

function process_turn(profile, turn)
  turn.duration = 0.0

  if turn.is_u_turn then
    turn.duration = turn.duration + profile.properties.u_turn_penalty
  end

  if turn.has_traffic_light then
    turn.duration = turn.duration + profile.properties.traffic_signal_penalty
  end

  turn.weight = turn.duration
end

return {
  setup = setup,
  process_way = process_way,
  process_node = process_node,
  process_turn = process_turn
}
