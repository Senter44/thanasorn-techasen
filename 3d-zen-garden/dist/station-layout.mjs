import {journeyMainStones} from './journey-route.mjs?v=1';

// The authored models retain their local coordinates; only placement changes.
const offsets = {projects: [-7, 4.7], about: [7, -4.7]};

export const stationAnchors = Object.freeze({
  toolkit: Object.freeze([-4, 2.2, -2]),
  projects: Object.freeze([-4, 2.75, 2.7]),
  // Station 02 sits on the fifth stone of the shared journey route.
  experience: Object.freeze([journeyMainStones[4].x, .25, journeyMainStones[4].z]),
  about: Object.freeze([3, 2.3, -2]),
  contact: Object.freeze([4.55, .35, 2.6]),
});

export function relocateStationPoint(station, point) {
  const offset = offsets[station];
  return offset ? {...point, x: point.x + offset[0], z: point.z + offset[1]} : point;
}

function stationForObject(name) {
  if (name.startsWith('Projects') || name === 'Focus01_RockIsland') return 'projects';
  if (['BambooMossClearing', 'Focus03_BambooBasin', 'DetailedBambooThicket', 'AboutFountain'].includes(name)) return 'about';
  return null;
}

export function swapGardenStations(root) {
  root.updateMatrixWorld(true);
  const move = object => {
    const station = stationForObject(object.name);
    if (!station) {
      for (const child of object.children) move(child);
      return;
    }
    // Stop at the outer station group, so nested meshes never receive two offsets.
    if (object.userData.stationLayout === 'swapped-01-03') return;
    const position = object.getWorldPosition(object.position.clone());
    position.x += offsets[station][0];
    position.z += offsets[station][1];
    if (object.parent) object.parent.worldToLocal(position);
    object.position.copy(position);
    object.userData.stationLayout = 'swapped-01-03';
  };
  move(root);
  root.updateMatrixWorld(true);
}
