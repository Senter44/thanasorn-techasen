import {journeyStones, isInsideJourneyStone} from './journey-route.mjs?v=2';
import {isInWaterway} from './connected-waterway.mjs?v=9';

const roofProfile = [
  [-4.08, 2.91], [-3.77, 2.86], [-3.43, 2.91], [-3.10, 3.04],
  [-2.75, 3.23], [-2.38, 3.44], [-2.0, 3.63], [-1.62, 3.44],
  [-1.25, 3.23], [-.90, 3.04], [-.57, 2.91], [-.23, 2.86], [.08, 2.91],
];

export function roofSurfaceAt(z) {
  if (z <= roofProfile[0][0]) return roofProfile[0][1];
  for (let i = 1; i < roofProfile.length; i++) {
    const [endZ, endY] = roofProfile[i];
    if (z <= endZ) {
      const [startZ, startY] = roofProfile[i - 1];
      return startY + (endY - startY) * (z - startZ) / (endZ - startZ);
    }
  }
  return roofProfile.at(-1)[1];
}

export function roofTilePlan() {
  const tiles = [];
  for (let column = 0; column < 30; column++) {
    for (let row = 0; row < 12; row++) {
      const x = -6.37 + column * .159;
      const z = -3.88 + row * .338;
      const slope = (roofSurfaceAt(z + .08) - roofSurfaceAt(z - .08)) / .16;
      tiles.push({x, y: roofSurfaceAt(z) + .07, z, tilt: -Math.atan(slope), shade: (column * 7 + row * 3) % 7});
    }
  }
  return tiles;
}

export function bridgePlankPlan() {
  return Array.from({length: 11}, (_, index) => ({
    x: 3.02 + index * .196,
    y: .19 + .18 * Math.sin(index * Math.PI / 10),
    z: 3.03,
  }));
}

// The plank plan is laid out along x around this point; the placement turns that
// line to cross the pond's right lobe, like the small bridge in the illustrated garden.
export const BRIDGE_LAYOUT_CENTER = Object.freeze({x: 4, z: 3.03});
export const BRIDGE_PLACEMENT = Object.freeze({x: 5.42, z: 2.6, yaw: -1.36});

// World position of a point given in the plank plan's layout coordinates.
export function placeBridgePoint({x, z}) {
  const dx = x - BRIDGE_LAYOUT_CENTER.x, dz = z - BRIDGE_LAYOUT_CENTER.z;
  const cos = Math.cos(BRIDGE_PLACEMENT.yaw), sin = Math.sin(BRIDGE_PLACEMENT.yaw);
  return {x: BRIDGE_PLACEMENT.x + dx * cos + dz * sin, z: BRIDGE_PLACEMENT.z - dx * sin + dz * cos};
}

export function scatterEllipse({seed, count, x, z, radiusX, radiusZ, inner = 0}) {
  if (!Number.isInteger(count) || count < 0 || !Number.isFinite(radiusX) || !Number.isFinite(radiusZ) || radiusX <= 0 || radiusZ <= 0 || inner < 0 || inner >= 1) {
    throw new RangeError('Invalid scatter dimensions');
  }
  let value = seed >>> 0;
  const random = () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 4294967296;
  };
  const points = [];
  for (let i = 0; i < count; i++) {
    const angle = random() * Math.PI * 2;
    const distance = Math.sqrt(inner * inner + random() * (1 - inner * inner));
    points.push({x: x + Math.cos(angle) * radiusX * distance, z: z + Math.sin(angle) * radiusZ * distance, variation: random()});
  }
  return points;
}

const TUFT_CLEARANCE = .06;
const PLANT_CLEARANCE = .12;
const PLANT_RADIUS = .2;

export function gardenGroundcoverPlan() {
  const plan = {
    projects: scatterEllipse({seed: 101, count: 36, x: 3, z: -2, radiusX: 1.85, radiusZ: 1.25, inner: .69}),
    experience: journeyStones.flatMap(({x, z}, index) => scatterEllipse({seed: 303 + index * 17, count: 4, x, z, radiusX: .63, radiusZ: .44, inner: .8})),
    // The shishi-odoshi pool takes part of the lawn ring, so it scatters a few more.
    about: scatterEllipse({seed: 509, count: 44, x: -4, z: 2.6, radiusX: 1.9, radiusZ: 1.55, inner: .68}),
    toolkit: scatterEllipse({seed: 709, count: 32, x: -4, z: -2, radiusX: 2.6, radiusZ: 1.85, inner: .84}),
    contact: scatterEllipse({seed: 907, count: 34, x: 4, z: 2.5, radiusX: 2.1, radiusZ: 1.45, inner: .82}),
  };
  // Tufts rise to about .27 while stone tops stand at .17, so keep them off every footprint,
  // and out of the pool and pond, where they would show through the water.
  return Object.fromEntries(Object.entries(plan).map(([station, points]) => [
    station,
    points.filter(({x, z}) => !isInsideJourneyStone(x, z, TUFT_CLEARANCE) && !isInWaterway(x, z)),
  ]));
}

// The middle of the sand stays open so the raked lines read clearly.
export function gardenMeadowPlan() {
  return [
    {x: -.05, z: -3.36, radiusX: 1.25, radiusZ: .55, seed: 1103},
    {x: 5.92, z: -3.18, radiusX: 1.0, radiusZ: .65, seed: 1201},
    {x: 6.08, z: -.88, radiusX: .86, radiusZ: 1.2, seed: 1301},
    {x: -6.34, z: .68, radiusX: .61, radiusZ: .84, seed: 1357},
    {x: -6.12, z: 3.43, radiusX: .8, radiusZ: .56, seed: 1409},
    {x: -3.53, z: 3.62, radiusX: 1.2, radiusZ: .55, seed: 1501},
    {x: 6.13, z: 3.65, radiusX: .66, radiusZ: .51, seed: 1907},
  ];
}

const MEADOW_TUFTS_PER_PATCH = 20;

export function gardenMeadowTuftPlan() {
  return gardenMeadowPlan().flatMap(({seed, x, z, radiusX, radiusZ}) =>
    scatterEllipse({seed, count: MEADOW_TUFTS_PER_PATCH, x, z, radiusX: radiusX * .83, radiusZ: radiusZ * .83}));
}

// Gravel edges every stone of the route, and stays off the stones and the water.
export function journeyGravelPlan() {
  return journeyStones
    .flatMap(({x, z}, index) => scatterEllipse({seed: 119 + index * 29, count: 8, x, z, radiusX: .73, radiusZ: .52, inner: .76}))
    .filter(({x, z}) => !isInsideJourneyStone(x, z, .02) && !isInWaterway(x, z));
}

const waterDirections = Array.from({length: 8}, (_, index) => index * Math.PI / 4);
const isDryAround = (x, z, radius) => !isInWaterway(x, z)
  && waterDirections.every(angle => !isInWaterway(x + Math.cos(angle) * radius, z + Math.sin(angle) * radius));

// One tuft of wild grass beside every other stone, alternating sides along the route.
export function journeyPlantPlan() {
  const plants = [];
  journeyStones.forEach((stone, index) => {
    if (index % 2) return;
    const normalX = -Math.sin(stone.heading), normalZ = Math.cos(stone.heading);
    const reach = stone.across + .38;
    const sides = [1, -1].map(side => ({x: stone.x + normalX * reach * side, z: stone.z + normalZ * reach * side}));
    const point = sides[(index / 2) % 2];
    if (isInsideJourneyStone(point.x, point.z, PLANT_CLEARANCE) || !isDryAround(point.x, point.z, PLANT_RADIUS)) return;
    plants.push({x: point.x, z: point.z, seed: Math.round((point.x + point.z) * 10)});
  });
  return plants;
}

// Bamboo around the shishi-odoshi lawn (station 03): the original stalks behind and
// beside the pool plus clumps that curve around its back and sides. Nothing stands in
// front of the pool, where it would hide the shishi-odoshi from the camera. Each clump
// holds a few stalks of varied height and girth; any stalk that would stand in the
// water, on a stepping stone, inside the shishi-odoshi rig or against another stalk is dropped.
const ORIGINAL_BAMBOO = [[-3.07, 2.06, 2.65], [-2.82, 2.72, 2.9], [-5.35, 1.76, 2.36]];
const BAMBOO_CLUMPS = [[-6.05, 1.55], [-6.2, 2.45], [-6.15, 3.1], [-2.45, 2.25], [-5.05, 1.2], [-2.6, 3.05]];
// Furthest toward the camera a stalk may stand: the back half of the pool and no closer.
const BAMBOO_FRONT_LIMIT_Z = 3.3;
const CLUMP_OFFSETS = [[0, 0], [.24, .1], [-.13, .22]];
const STALK_CLEARANCE = .12;
const SHISHI_RIG_ZONE = {minX: -4.7, maxX: -3.2, minZ: 1.3, maxZ: 2.75};
const insideRigZone = (x, z) => x > SHISHI_RIG_ZONE.minX && x < SHISHI_RIG_ZONE.maxX && z > SHISHI_RIG_ZONE.minZ && z < SHISHI_RIG_ZONE.maxZ;

export function bambooGrovePlan() {
  const stalks = ORIGINAL_BAMBOO.map(([x, z, height], index) => ({x, z, height, radius: .035 + (index % 3) * .006}));
  BAMBOO_CLUMPS.forEach(([cx, cz], clump) => {
    CLUMP_OFFSETS.forEach(([dx, dz], index) => {
      const x = +(cx + dx).toFixed(2), z = +(cz + dz).toFixed(2);
      const seed = clump * 4 + index;
      const candidate = {x, z, height: +(1.9 + ((seed * 37) % 9) * .1).toFixed(2), radius: +(.029 + ((seed * 13) % 5) * .004).toFixed(3)};
      const clear = isDryAround(x, z, .2)
        && !journeyStones.some(stone => Math.hypot(stone.x - x, stone.z - z) < stone.along + .25)
        && !insideRigZone(x, z)
        && z <= BAMBOO_FRONT_LIMIT_Z
        && stalks.every(other => Math.hypot(other.x - x, other.z - z) > STALK_CLEARANCE);
      if (clear) stalks.push(candidate);
    });
  });
  return stalks;
}

// Trees along both side edges, like the illustrated garden: red maples down the left
// and in the top-right corner, green trees and a pine down the right, and two low
// shrubs at the front so nothing hides the pool, path or pond. They also cover the
// strip of table side that shows on very wide screens. Each keeps clear of the corner
// lanterns, the water, the path and every station.
const EDGE_TREES = [
  {kind: 'maple', x: -7.2, z: -1.2, height: 2.2, spread: .9},
  {kind: 'maple', x: -6.8, z: .25, height: 2.0, spread: .85},
  {kind: 'green', x: -6.85, z: 1.95, height: 2.3, spread: .8},
  {kind: 'maple', x: -7.2, z: 3.05, height: 1.8, spread: .85},
  {kind: 'maple', x: 6.0, z: -4.25, height: 2.4, spread: 1.0},
  {kind: 'green', x: 7.2, z: -1.6, height: 2.3, spread: .85},
  {kind: 'green', x: 7.3, z: .5, height: 2.1, spread: .8},
  {kind: 'pine', x: 7.2, z: 2.6, height: 2.4, spread: .75},
  {kind: 'shrub', x: -2.2, z: 4.4, height: .45, spread: .45},
  {kind: 'shrub', x: 2.0, z: 4.4, height: .45, spread: .45},
];

export function edgeTreePlan() {
  return EDGE_TREES.map((tree, index) => ({...tree, seed: 401 + index * 31}));
}
