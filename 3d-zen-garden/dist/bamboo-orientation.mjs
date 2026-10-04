import * as THREE from './vendor/three.module.js';

const presentationYaw = 22 * Math.PI / 180;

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
