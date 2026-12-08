import {journeyMainStones} from './journey-route.mjs?v=2';

// Marker anchors for the five portfolio stations. The authored Blender layout already
// matches the illustrated garden: pavilion top left, rock island top right, moss lawn
// with the shishi-odoshi bottom left, pond bottom right.
export const stationAnchors = Object.freeze({
  toolkit: Object.freeze([-4, 2.2, -2]),
  projects: Object.freeze([3, 2.75, -2]),
  // Station 02 sits on the fifth stone of the shared journey route.
  experience: Object.freeze([journeyMainStones[4].x, .25, journeyMainStones[4].z]),
  about: Object.freeze([-4, 2.3, 2.7]),
  contact: Object.freeze([4, .35, 2.45]),
  // Station 06 sits on the stone lantern by the pavilion steps (focus-details.js).
  learning: Object.freeze([-1.55, 1.05, -.22]),
});
