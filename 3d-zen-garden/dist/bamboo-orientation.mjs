import * as THREE from './vendor/three.module.js';
import {BambooGeometry as geometry} from './fluid/geometry.mjs?v=2';

const presentationYaw = 70 * Math.PI / 180;

// Overall size of the shishi-odoshi rig. At .04 it stands about 2 units tall, roughly half
// the pavilion. The water physics copies the rig's transform, so it scales with it.
export const FOUNTAIN_SCALE = .04;
// Root height that keeps the post feet on the ground (.02 below the sand) at FOUNTAIN_SCALE.
export const FOUNTAIN_LIFT = .066;

export function faceBambooTowardCamera(bambooRoot, basin) {
  bambooRoot.updateWorldMatrix(true, true);
  const center = basin.getWorldPosition(new THREE.Vector3());
  const delta = presentationYaw - (bambooRoot.userData.presentationYaw ?? 0);
  // Rotate the complete feeder/hinge/spout rig around the stationary basin.
  const transform = new THREE.Matrix4().makeTranslation(center.x, center.y, center.z)
    .multiply(new THREE.Matrix4().makeRotationY(delta))
    .multiply(new THREE.Matrix4().makeTranslation(-center.x, -center.y, -center.z))
    .multiply(bambooRoot.matrixWorld);
  if (bambooRoot.parent) transform.premultiply(bambooRoot.parent.matrixWorld.clone().invert());
  transform.decompose(bambooRoot.position, bambooRoot.quaternion, bambooRoot.scale);
  bambooRoot.userData.presentationYaw = presentationYaw;
  bambooRoot.updateMatrixWorld(true);
  return new THREE.Vector3(-.12, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), presentationYaw);
}

// Child-node fixes only: bambooRoot itself never moves, because particle-water.mjs
// copies its matrixWorld. Every value is absolute (or derived from the current
// bounds), so repeated calls leave the rig unchanged.
const postExtensions = {
  Upright_bamboo_support: {scaleY: 1.148, z: -13.93},
  Upright_bamboo_support001: {scaleY: 1.148, z: -13.93},
  Feeder_support: {scaleY: 1.081, z: -22.18},
};

export function settleBambooRig(bambooRoot, material) {
  // Lengthen each floating post downward (its top stays put) until it meets the ground.
  for (const [name, {scaleY, z}] of Object.entries(postExtensions)) {
    const post = bambooRoot.getObjectByName(name);
    if (!post) continue;
    post.scale.y = scaleY;
    post.position.z = z;
  }
  const stone = bambooRoot.getObjectByName('Return_stop_stone');
  if (stone) {
    stone.material = material;
    stone.scale.z = 5;
    bambooRoot.updateWorldMatrix(true, true);
    const bottom = new THREE.Box3().setFromObject(stone, true).min.y;
    // Move the stone along the world Y axis by expressing that shift in its parent's frame.
    const toParent = stone.parent.matrixWorld.clone().invert();
    const shift = new THREE.Vector3(0, -bottom, 0).applyMatrix4(toParent)
      .sub(new THREE.Vector3().applyMatrix4(toParent));
    stone.position.add(shift);
  }
  bambooRoot.updateMatrixWorld(true);
}

// Scale the tube about its axle, using the same size as the water physics.
export function scaleBambooAboutAxle(bamboo) {
  bamboo.scale.setScalar(geometry.scale);
  bamboo.position.set(-geometry.axle*geometry.scale,0,0);
}
