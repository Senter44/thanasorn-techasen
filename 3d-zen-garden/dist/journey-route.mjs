// The one list of stepping stones. The stone mesh, gravel, plants, tufts and the
// station 02 anchor all derive from it, so they cannot drift apart.
// Each entry is [x, z, along, across, fit]: world position, semi-axes along and
// across the path, and an optional shrink factor (never above 1).

// Stone height matches the shipped stones: centre y .055, vertical semi-axis .115.
export const JOURNEY_STONE_CENTER_Y = .055;
export const JOURNEY_STONE_HALF_HEIGHT = .115;

// The main route runs from the pavilion step to the west end of the bridge.
const main = [
  [-3.6, .55, .38, .30], [-2.75, .85, .38, .30], [-1.9, 1.15, .38, .30],
  [-1.05, 1.45, .38, .30], [-.2, 1.75, .38, .30], [.65, 2.05, .38, .30],
  [1.5, 2.4, .34, .28], [2.14, 2.74, .30, .25],
  // The landing stone and the first east stone are trimmed by 6% so their rotated
  // rims stay off the first and last bridge plank.
  [2.68, 3.0, .24, .19, .94],
];
// A branch leaves the third main stone for the stone stack's moss island.
const branch = [[-2.2, 2.0, .38, .30], [-2.45, 2.85, .38, .30]];
// Beyond the bridge, the route turns south along the bank toward the bamboo.
const east = [
  [5.03, 3.03, .36, .30, .94], [5.3, 2.25, .38, .30], [5.2, 1.4, .38, .30],
  [5.0, .55, .38, .30], [4.7, -.3, .38, .30], [4.4, -1.1, .38, .30],
];

// A stone faces the next stone on its chain; the last stone faces away from the previous one.
function chainHeadings(chain) {
  return chain.map((stone, index) => {
    const from = index < chain.length - 1 ? stone : chain[index - 1];
    const to = index < chain.length - 1 ? chain[index + 1] : stone;
    return Math.atan2(to[1] - from[1], to[0] - from[0]);
  });
}

function build(chain, headings) {
  return chain.map(([x, z, along, across, fit = 1], index) =>
    Object.freeze({x, z, along: along * fit, across: across * fit, heading: headings[index]}));
}

const branchChain = [main[2], ...branch];
const branchHeadings = chainHeadings(branchChain).slice(1);

export const journeyMainStones = Object.freeze(build(main, chainHeadings(main)));
export const journeyBranchStones = Object.freeze(build(branch, branchHeadings));
export const journeyEastStones = Object.freeze(build(east, chainHeadings(east)));
export const journeyStones = Object.freeze([...journeyMainStones, ...journeyBranchStones, ...journeyEastStones]);

// True when a point lies inside a stone's footprint, grown by `margin` on every side.
export function isInsideJourneyStone(x, z, margin = 0) {
  return journeyStones.some(stone => {
    const dx = x - stone.x, dz = z - stone.z;
    const u = dx * Math.cos(stone.heading) + dz * Math.sin(stone.heading);
    const v = -dx * Math.sin(stone.heading) + dz * Math.cos(stone.heading);
    return (u / (stone.along + margin)) ** 2 + (v / (stone.across + margin)) ** 2 < 1;
  });
}
