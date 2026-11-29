// Default orbit framing. Desktop frames the whole rounded platform for aspects 1.51-2.02;
// the narrow pose is the original portrait framing.
export function defaultCameraPose(narrow) {
  return narrow
    ? {position: [13, 18, 22.5], target: [0, -.3, 0], minDistance: 23, maxDistance: 45}
    : {position: [8.9, 10.05, 13.9], target: [.12, -.65, .2], minDistance: 14, maxDistance: 36};
}
