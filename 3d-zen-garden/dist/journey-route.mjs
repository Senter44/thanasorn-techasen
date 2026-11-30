// The one list of stepping stones. The stone mesh, gravel, plants, tufts and the
// station 02 anchor all derive from it, so they cannot drift apart.
// Each entry is [x, z, along, across, fit]: world position, semi-axes along and
// across the path, and an optional shrink factor (never above 1).

// Stone height matches the shipped stones: centre y .055, vertical semi-axis .115.
export const JOURNEY_STONE_CENTER_Y = .055;
export const JOURNEY_STONE_HALF_HEIGHT = .115;

// The main route leaves the pavilion step and winds down the middle of the garden,
// between the moss lawn and the pond, toward the front edge.
const main = [
  [-3.6, .55, .38, .30], [-2.75, .72, .38, .30], [-1.92, .98, .38, .30],
  [-1.17, 1.38, .38, .30], [-.62, 2.05, .38, .30], [-.38, 2.88, .38, .30],
  [-.42, 3.74, .38, .30],
];
// A branch leaves the third main stone and climbs to the stone stack's rock island.
const branch = [
  [-1.18, .56, .38, .30], [-.44, .14, .38, .30], [.3, -.28, .38, .30],
  [1.04, -.7, .38, .30], [1.78, -1.12, .38, .30],
];
// The pond needs no crossing now, so there is no east leg.
const east = [];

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
