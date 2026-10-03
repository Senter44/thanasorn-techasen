import * as THREE from './vendor/three.module.js';
import {rockRelief} from './surface-pattern.mjs';

function pebbleGeometry(seed, width, height, depth) {
  const geometry = new THREE.SphereGeometry(1, 48, 24);
  const positions = geometry.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
    const angle = Math.atan2(z, x);
    const edge = 1 + .045 * Math.sin(angle * 3 + seed) + .025 * Math.cos(angle * 5 - seed);
    const grain = rockRelief(x * 2, y, z * 2, seed) * .022;
    // Flatten the small contact patches so adjacent stones rest together.
    // Keep their tops level; asymmetry comes from the outline, not floating tips.
    const rise = THREE.MathUtils.clamp(y / .94, -1, 1);
    const relief = grain * (1 - Math.abs(rise));
    positions.setXYZ(i,
      x * (edge + grain) * width / 2,
      (rise + relief) * height / 2,
      z * (edge + grain) * depth / 2,
    );
  }
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

function retainGroundMoss(mesh) {
  const source = mesh.geometry;
  const positions = source.attributes.position;
  const indices = source.index?.array ?? Array.from({length: positions.count}, (_, index) => index);
  const point = new THREE.Vector3();
  const ground = Array.from({length: positions.count}, (_, index) =>
    point.fromBufferAttribute(positions, index).applyMatrix4(mesh.matrixWorld).y < .2);
  const kept = [];
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2];
    if (ground[a] && ground[b] && ground[c]) kept.push(a, b, c);
  }
  // The shipped GLB merges the moss island and one elevated boulder cap.
  // Keep the original island triangles, UVs and material without the old cap.
  mesh.geometry = source.clone();
  mesh.geometry.setIndex(kept);
}

export function replaceProjectStones(root) {
  const existing = root.getObjectByName('ProjectsBalancedStoneStack');
  if (existing) return existing;
  root.updateMatrixWorld(true);
  const removed = [];
  root.traverse(object => {
    if (!object.isMesh) return;
    if (object.name === 'Projects_Velvet_moss_01') retainGroundMoss(object);
    else if (/^Projects(?:StandingStone_|MossCap_|_Weathered_basalt_|_Velvet_moss_)/.test(object.name)) removed.push(object);
  });
  for (const mesh of removed) mesh.removeFromParent();

  const stack = new THREE.Group();
  stack.name = 'ProjectsBalancedStoneStack';
  stack.position.set(3, .12, -2);
  // Width, height, depth, horizontal offset, turn, and natural mineral tone.
  const stones = [
    [1.88, .56, 1.31, -.02, .02, -.09, 0xd6e1d9],
    [1.57, .48, 1.10, .045, -.015, .13, 0xf1e3cd],
    [1.29, .43, .91, -.04, .025, -.16, 0xaebab6],
    [1.02, .37, .75, .025, 0, .08, 0xf3f0e3],
    [.70, .31, .53, -.015, -.005, -.11, 0xd2dace],
  ];
  let bottom = 0;
  stones.forEach(([width, height, depth, x, z, turn, color], index) => {
    const stone = new THREE.Mesh(
      pebbleGeometry(83 + index * 19, width, height, depth),
      new THREE.MeshStandardMaterial({color, roughness: .96}),
    );
    stone.name = `ProjectsStackStone_${String(index).padStart(2, '0')}`;
    stone.position.set(x, bottom + height / 2, z);
    stone.rotation.y = turn;
    stone.castShadow = true;
    stone.receiveShadow = true;
    stack.add(stone);
    bottom += height - .008;
  });
  root.add(stack);
  return stack;
}
