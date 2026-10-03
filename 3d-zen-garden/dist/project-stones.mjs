import * as THREE from './vendor/three.module.js';
import {rockRelief, sampleSurface} from './surface-pattern.mjs';

function mineralGrainTexture() {
  const size = 256;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const {r, g, b} = sampleSurface('stone', x, y);
      let hash = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263);
      hash = (Math.imul(hash ^ (hash >>> 13), 1274126177) ^ (hash >>> 16)) >>> 0;
      let shade = Math.round(THREE.MathUtils.clamp(220 + ((r + g + b) / 3 - 224) * .6, 160, 250));
      if (hash % 101 < 5) shade = 60 + hash % 35;
      else if (hash % 43 < 3) shade = 252;
      pixels.set([shade, shade, shade, 255], (y * size + x) * 4);
    }
  }
  // Neutral quartz and dark mineral flecks let the rose/ochre albedo show
  // through, without multiplying it by the old dark gray rock photograph.
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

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
    [1.88, .56, 1.31, -.02, .02, -.09, 0xd3aaa3],
    [1.57, .48, 1.10, .045, -.015, .13, 0xe7b475],
    [1.29, .43, .91, -.04, .025, -.16, 0xdcb7b2],
    [1.02, .37, .75, .025, 0, .08, 0xedc08a],
    [.70, .31, .53, -.015, -.005, -.11, 0xd7b0ac],
  ];
  const grain = mineralGrainTexture();
  let bottom = 0;
  stones.forEach(([width, height, depth, x, z, turn, color], index) => {
    const stone = new THREE.Mesh(
      pebbleGeometry(83 + index * 19, width, height, depth),
      new THREE.MeshStandardMaterial({color, map: grain, roughness: .96}),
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
