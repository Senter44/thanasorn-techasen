import * as THREE from './vendor/three.module.js';
import {sampleSurface} from './surface-pattern.mjs';

function stoneMaterial() {
  const size = 128;
  const color = new Uint8Array(size * size * 4);
  const relief = new Uint8Array(color.length);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const grain = sampleSurface('stone', x * 2, y * 2);
      const index = (y * size + x) * 4;
      color.set([grain.r, grain.g, grain.b, 255], index);
      relief.set([grain.bump, grain.bump, grain.bump, 255], index);
    }
  }
  const map = new THREE.DataTexture(color, size, size);
  const bumpMap = new THREE.DataTexture(relief, size, size);
  map.colorSpace = THREE.SRGBColorSpace;
  for (const texture of [map, bumpMap]) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
  }
  return new THREE.MeshStandardMaterial({
    color: 0xa0a18b, map, bumpMap, bumpScale: .035, roughness: .96,
  });
}

function buildLantern() {
  const lantern = new THREE.Group();
  const stone = stoneMaterial();
  const core = new THREE.MeshStandardMaterial({
    color: 0xf4d9a5, emissive: 0x71522b, emissiveIntensity: .15, roughness: .7,
  });
  const add = (name, geometry, material = stone) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = true;
    lantern.add(mesh);
    return mesh;
  };
  const carved = (name, profile, sides = 8) => {
    const points = profile.map(([radius, height]) => new THREE.Vector2(radius, height));
    const mesh = add(name, new THREE.LatheGeometry(points, sides));
    mesh.rotation.y = Math.PI / 4;
    return mesh;
  };

  carved('LanternFoot', [[0, 0], [.36, 0], [.4, .035], [.4, .12], [.34, .18], [0, .18]]);
  carved('LanternPedestal', [[0, .17], [.22, .17], [.22, .23], [.16, .3],
    [.12, .36], [.115, .62], [.16, .69], [.23, .73], [0, .73]]);
  carved('LanternChamberSill', [[0, .71], [.24, .71], [.3, .77], [.3, .83], [.24, .85], [0, .85]], 4);

  const postGeometry = new THREE.BoxGeometry(.075, .34, .075);
  for (const x of [-.17, .17]) {
    for (const z of [-.17, .17]) {
      add('LanternWindowPost', postGeometry).position.set(x, 1, z);
    }
  }
  const glow = add('CornerLanternWarmCore', new THREE.BoxGeometry(.23, .25, .23), core);
  glow.position.y = 1;
  glow.castShadow = glow.receiveShadow = false;

  carved('LanternChamberLintel', [[0, 1.15], [.29, 1.15], [.31, 1.19], [0, 1.19]], 4);
  // A four-sided, concave cap with lifted eaves gives the stone roof its silhouette.
  carved('LanternRoof', [[0, 1.18], [.6, 1.18], [.67, 1.235], [.63, 1.245],
    [.49, 1.23], [.37, 1.28], [.25, 1.38], [.16, 1.44], [0, 1.44]], 4);
  carved('LanternFinial', [[0, 1.42], [.11, 1.42], [.13, 1.47], [.12, 1.53],
    [.065, 1.58], [.04, 1.65], [0, 1.69]], 12);
  return lantern;
}

export function addCornerLanterns(scene) {
  const existing = scene.getObjectByName('CornerStoneLanterns');
  if (existing) return existing;
  const group = new THREE.Group();
  group.name = 'CornerStoneLanterns';
  const prototype = buildLantern();
  // One in each corner, inset from the rounded platform edge. BackLeft sits a
  // little deeper to clear the maple trunk. Geometry and textures are shared.
  for (const [name, x, z] of [
    ['BackLeft', -7.1, -4.15], ['BackRight', 6.95, -3.9],
    ['FrontLeft', -6.95, 3.9], ['FrontRight', 6.95, 3.9],
  ]) {
    const lantern = prototype.clone();
    lantern.name = `CornerLantern${name}`;
    lantern.position.set(x, .015, z);
    // Scale the object, not the geometry, so the shared geometry stays shared.
    if (name === 'FrontRight') lantern.scale.setScalar(.78);
    group.add(lantern);
  }
  scene.add(group);
  return group;
}
