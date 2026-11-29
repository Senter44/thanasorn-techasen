import {relocateStationPoint} from './station-layout.mjs?v=3';
import {journeyStones, isInsideJourneyStone} from './journey-route.mjs?v=1';
import {isInWaterway} from './connected-waterway.mjs?v=8';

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
    experience: journeyStones.flatMap(({x, z}, index) => scatterEllipse({seed: 303 + index * 17, count: 3, x, z, radiusX: .63, radiusZ: .44, inner: .8})),
    about: scatterEllipse({seed: 509, count: 32, x: -4, z: 2.6, radiusX: 1.9, radiusZ: 1.55, inner: .68}),
    toolkit: scatterEllipse({seed: 709, count: 32, x: -4, z: -2, radiusX: 2.6, radiusZ: 1.85, inner: .84}),
    contact: scatterEllipse({seed: 907, count: 34, x: 4, z: 2.5, radiusX: 2.1, radiusZ: 1.45, inner: .82}),
  };
  // Tufts rise to about .27 while stone tops stand at .17, so keep them off every footprint.
  return Object.fromEntries(Object.entries(plan).map(([station, points]) => [
    station,
    points.map(point => relocateStationPoint(station, point)).filter(({x, z}) => !isInsideJourneyStone(x, z, TUFT_CLEARANCE)),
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

// One tuft of wild grass beside every other stone. The side alternates along the
// route, except on the east leg where it is always the side away from the pond.
export function journeyPlantPlan() {
  const pondCenter = {x: 3.03, z: .35};
  const plants = [];
  journeyStones.forEach((stone, index) => {
    // The stones at either end of the bridge keep clear of its rails.
    if (index % 2 || index === 8) return;
    const normalX = -Math.sin(stone.heading), normalZ = Math.cos(stone.heading);
    const reach = stone.across + .38;
    const sides = [1, -1].map(side => ({x: stone.x + normalX * reach * side, z: stone.z + normalZ * reach * side}));
    const awayFromPond = sides.reduce((far, side) =>
      Math.hypot(side.x - pondCenter.x, side.z - pondCenter.z) > Math.hypot(far.x - pondCenter.x, far.z - pondCenter.z) ? side : far);
    const point = index >= 11 ? awayFromPond : sides[(index / 2) % 2];
    if (isInsideJourneyStone(point.x, point.z, PLANT_CLEARANCE) || !isDryAround(point.x, point.z, PLANT_RADIUS)) return;
    plants.push({x: point.x, z: point.z, seed: Math.round((point.x + point.z) * 10)});
  });
  return plants;
}
