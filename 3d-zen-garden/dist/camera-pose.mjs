// Default orbit framing: a front view tilted about 55 degrees, like the illustrated
// garden. Desktop shows the whole garden (every marker, the shishi-odoshi pool and
// the pond) and fills frames up to about 1.7:1; on wider screens a strip of the table
// sides shows, which the edge planting covers. The narrow pose keeps the whole garden
// visible on portrait screens.
export function defaultCameraPose(narrow) {
  return narrow
    ? {position: [0, 17.5, 12.5], target: [0, -.3, .3], minDistance: 12, maxDistance: 40}
    : {position: [0, 10, 6.4], target: [0, -.2, .3], minDistance: 7, maxDistance: 32};
}
