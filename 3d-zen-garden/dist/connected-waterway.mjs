import * as THREE from './vendor/three.module.js';
import {rockRelief} from './surface-pattern.mjs';
import {fountainCycle} from './garden-math.mjs?v=2';

// The shishi-odoshi's small stone pool on the moss lawn (station 03), centred on
// the authored basin. The bamboo pours here, so the live water and ripples use it.
const pondCenter = new THREE.Vector2(-4.95, 2.7);
// Shared with the raked sand shader, so the rings follow the real shoreline.
export const waterwayEllipse = Object.freeze({
  center: Object.freeze({x: pondCenter.x, z: pondCenter.y}),
  radiusX: .95,
  radiusZ: .78,
  rotation: 0,
});
// The authored Blender pond (station 05) at the bottom right, kept as calm water.
export const gardenPondEllipse = Object.freeze({
  center: Object.freeze({x: 4.05, z: 2.45}),
  radiusX: 1.75,
  radiusZ: 1.15,
  rotation: 0,
});
const shore = new THREE.EllipseCurve(pondCenter.x, pondCenter.y, waterwayEllipse.radiusX, waterwayEllipse.radiusZ, 0, Math.PI * 2, false, waterwayEllipse.rotation);
const contour = shore.getPoints(128).slice(0, -1);
const controllers = new WeakMap();

export function waterwayOutline() {
  return contour.map(point => point.clone());
}

function isInsidePolygon(points, x, z) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i], b = points[j];
    if ((a.y > z) !== (b.y > z) && x < (b.x - a.x) * (z - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

export function isInShishiPool(x, z) {
  return isInsidePolygon(contour, x, z);
}

export function isInGardenPond(x, z) {
  const {center, radiusX, radiusZ} = gardenPondEllipse;
  return ((x - center.x) / radiusX) ** 2 + ((z - center.z) / radiusZ) ** 2 < 1;
}

// Any standing water: plants, gravel and stepping stones keep clear of both.
export function isInWaterway(x, z) {
  return isInShishiPool(x, z) || isInGardenPond(x, z);
}

export function waterwayHeight() {
  return .14;
}

function waterGeometry() {
  // A regular surface mesh keeps the oval and its water texture evenly sampled.
  const positions = [], uv = [], indices = [];
  const addPoint = (x, z) => {positions.push(x, waterwayHeight(z), z); uv.push(x * .24, z * .24);};
  addPoint(pondCenter.x, pondCenter.y);
  const segments = contour.length, rings = 48;
  for (let ring = 1; ring <= rings; ring++) {
    for (const point of contour) {
      addPoint(THREE.MathUtils.lerp(pondCenter.x, point.x, ring / rings), THREE.MathUtils.lerp(pondCenter.y, point.y, ring / rings));
    }
    for (let i = 0; i < segments; i++) {
      const next = (i + 1) % segments;
      const outer = 1 + (ring - 1) * segments;
      if (ring === 1) indices.push(0, outer + next, outer + i);
      else {
        const inner = outer - segments;
        indices.push(inner + i, inner + next, outer + i, inner + next, outer + next, outer + i);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function clearWaterFootprint(scene) {
  const matrix = new THREE.Matrix4(), worldMatrix = new THREE.Matrix4();
  const position = new THREE.Vector3(), color = new THREE.Color();
  scene.traverse(object => {
    if (object.isInstancedMesh) {
      let kept = 0;
      for (let i = 0; i < object.count; i++) {
        object.getMatrixAt(i, matrix);
        worldMatrix.multiplyMatrices(object.matrixWorld, matrix);
        position.setFromMatrixPosition(worldMatrix);
        if (position.y < .3 && isInWaterway(position.x, position.z)) continue;
        object.setMatrixAt(kept, matrix);
        if (object.instanceColor) {object.getColorAt(i, color); object.setColorAt(kept, color);}
        kept++;
      }
      object.count = kept;
      object.instanceMatrix.needsUpdate = true;
      if (object.instanceColor) object.instanceColor.needsUpdate = true;
      object.computeBoundingSphere();
    } else if (object.isMesh && object.parent?.name === 'Focus03_BambooBasin') {
      // Small ferns in the new pond should not protrude through its surface.
      new THREE.Box3().setFromObject(object).getCenter(position);
      if (isInWaterway(position.x, position.z)) object.visible = false;
    }
  });
}

// Rim stones: radius (largest horizontal half-width), neighbour spacing as a share
// of the two radii, and the cap on a single step. Spacing below the sum of the
// narrowest half-widths (.88 of the radius) keeps neighbours overlapping.
// Sized for the small shishi-odoshi pool: pebbles rather than boulders.
const BANK_RADIUS_MIN = .08, BANK_RADIUS_RANGE = .08;
const BANK_SPACING_MIN = .55, BANK_SPACING_RANGE = .23;
const BANK_STEP_LIMIT = .22;
const BANK_SQUASH = .88, BANK_HEIGHT = .65;
const BANK_MOSS_MIN = 8, BANK_MOSS_MAX = 12;

function seededRandom(seed) {
  let value = seed >>> 0;
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

// Walks the shoreline by arc length. The step count is the first that reaches the
// perimeter, and the steps are then scaled so the last one closes the loop.
function bankPlan() {
  const random = seededRandom(5309);
  const perimeter = shore.getLength();
  // The last step runs back to the first stone, so it closes the loop.
  const stepsOf = stones => stones.map((stone, i) =>
    Math.min(BANK_STEP_LIMIT, stone.spacing * (stone.radius + stones[(i + 1) % stones.length].radius)));
  const total = steps => steps.reduce((sum, step) => sum + step, 0);
  const stones = [];
  do {
    stones.push({radius: BANK_RADIUS_MIN + random() * BANK_RADIUS_RANGE, spacing: BANK_SPACING_MIN + random() * BANK_SPACING_RANGE});
  } while (total(stepsOf(stones)) < perimeter);
  const steps = stepsOf(stones);
  const scale = perimeter / total(steps);
  let distance = 0;
  return stones.map((stone, i) => {
    const point = shore.getPointAt(distance / perimeter);
    distance += steps[i] * scale;
    return {...stone, x: point.x, z: point.y, yaw: random() * Math.PI * 2, tiltX: (random() - .5) * .16, tiltZ: (random() - .5) * .16, shade: Math.floor(random() * 4)};
  });
}

// Moss caps go on seeded stones, one per stratum with jitter: irregular, never clumped.
function mossPicks(stoneCount, random) {
  const caps = BANK_MOSS_MIN + Math.floor(random() * (BANK_MOSS_MAX - BANK_MOSS_MIN + 1));
  return Array.from({length: caps}, (_, k) => Math.floor((k + .1 + random() * .8) / caps * stoneCount));
}

function addBanks(group, sourceMaterial) {
  const geometry = new THREE.SphereGeometry(1, 14, 9);
  const vertices = geometry.attributes.position;
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i), y = vertices.getY(i), z = vertices.getZ(i);
    const relief = 1 + rockRelief(x, y, z, 139) * .13;
    vertices.setXYZ(i, x * relief, y * relief, z * relief);
  }
  geometry.computeVertexNormals();
  const material = sourceMaterial?.isMeshStandardMaterial ? sourceMaterial.clone() : new THREE.MeshStandardMaterial();
  material.color.setHex(0xffffff);
  material.roughness = .98;
  const plan = bankPlan();
  const rocks = new THREE.InstancedMesh(geometry, material, plan.length);
  rocks.name = 'PondConnectedBank';
  rocks.castShadow = rocks.receiveShadow = true;
  rocks.userData.destination = 'about';
  const moss = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({color: 0x557344, roughness: 1}), BANK_MOSS_MAX);
  moss.name = 'WaterwayBankMoss'; moss.receiveShadow = true;
  const dummy = new THREE.Object3D();
  const shades = [0x889781, 0x9da48d, 0x7c8978, 0xa3ac95].map(c => new THREE.Color(c));
  const random = seededRandom(7717);
  const mossAt = new Set(mossPicks(plan.length, random));
  let mossCount = 0;
  plan.forEach((stone, i) => {
    const height = stone.radius * BANK_HEIGHT;
    dummy.position.set(stone.x, waterwayHeight(stone.z) + .025, stone.z);
    dummy.rotation.set(stone.tiltX, stone.yaw, stone.tiltZ);
    dummy.scale.set(stone.radius, height, stone.radius * BANK_SQUASH);
    dummy.updateMatrix(); rocks.setMatrixAt(i, dummy.matrix); rocks.setColorAt(i, shades[stone.shade]);
    if (mossAt.has(i)) {
      const cap = .5 + random() * .3;
      dummy.position.y += height * .92;
      dummy.scale.multiply(new THREE.Vector3(cap, .16, cap));
      dummy.updateMatrix(); moss.setMatrixAt(mossCount++, dummy.matrix);
    }
  });
  moss.count = mossCount;
  rocks.instanceMatrix.needsUpdate = moss.instanceMatrix.needsUpdate = true;
  rocks.instanceColor.needsUpdate = true;
  group.add(rocks, moss);
  return rocks;
}

function animateSurface(water, ripples) {
  const material = water.material;
  const textures = [];
  for (const [slot, speed] of [['map', .007], ['bumpMap', .018]]) {
    if (!material[slot]?.isTexture) continue;
    // Material.clone shares textures. Isolate offsets from the retired pond,
    // while reusing the image and allocating nothing in the animation loop.
    const texture = material[slot].clone();
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    material[slot] = texture;
    textures.push({texture, speed, x: texture.offset.x, y: texture.offset.y});
  }
  water.renderOrder = 1;
  // Draw transparent highlights after water; depth testing still hides them
  // behind the bridge, bamboo, and stone banks.
  ripples.forEach(ripple => {ripple.renderOrder = 2;});
  return time => {
    material.roughness = .18 + Math.sin(time * .8) * .035;
    material.bumpScale = .022 + Math.sin(time * .55) * .005;
    for (const {texture, speed, x, y} of textures) {
      texture.offset.set(x + (time * speed) % 1, y + (time * speed * .6) % 1);
    }
    const {splashAge} = fountainCycle(time);
    ripples.forEach((ripple, i) => {
      // Three outgoing waves per pour, followed by stillness while filling.
      const age = splashAge - i * .4;
      const phase = THREE.MathUtils.clamp(age / 1.6, 0, 1);
      ripple.visible = age > 0 && age < 1.6;
      ripple.scale.setScalar(1 + phase * 1.7);
      ripple.material.opacity = ripple.visible ? Math.min(phase / .12, 1) * (1 - phase) * .58 : 0;
    });
  };
}

export function addConnectedWaterway({scene, pond, basin, basinWater, selectable, ripples = []}) {
  if (!pond?.isMesh || !basin?.isMesh) return null;
  if (controllers.has(scene)) return controllers.get(scene);
  scene.updateMatrixWorld(true);
  const pondMeshes = [];
  scene.traverse(object => {
    if (!object.isMesh) return;
    for (let ancestor = object; ancestor; ancestor = ancestor.parent) {
      if (ancestor.name.startsWith('Pond')) {pondMeshes.push(object); break;}
    }
  });
  // The authored pond stays visible; its basalt only lends the pool banks a material.
  const oldBank = pondMeshes.find(object => object !== pond && !/moss/i.test(object.name));
  // The plain torus rim and flat disk of the old basin are replaced by the pool's
  // stones and animated surface: hide them from rendering and picking, but keep
  // them in the scene for normal disposal. The bamboo rig remains untouched.
  const oldMeshes = [basin];
  if (basinWater?.isMesh) oldMeshes.push(basinWater);
  for (const object of oldMeshes) object.visible = false;
  const hidden = new Set(oldMeshes);
  for (let i = selectable.length - 1; i >= 0; i--) if (hidden.has(selectable[i])) selectable.splice(i, 1);
  clearWaterFootprint(scene);

  const group = new THREE.Group(); group.name = 'ConnectedWaterway';
  const material = pond.material.clone();
  material.color.setHex(0x77aa98);
  material.transparent = true; material.opacity = .9;
  material.roughness = .2; material.depthWrite = false;
  material.polygonOffset = true; material.polygonOffsetFactor = -1; material.polygonOffsetUnits = -1;
  const water = new THREE.Mesh(waterGeometry(), material);
  water.name = 'ShishiPoolWater'; water.receiveShadow = true; water.userData.destination = 'about';
  const bedGeometry = water.geometry.clone();
  bedGeometry.translate(0, -.04, 0);
  const bed = new THREE.Mesh(bedGeometry, new THREE.MeshStandardMaterial({color: 0x4d7060, roughness: .95}));
  bed.name = 'WaterwayBed'; bed.receiveShadow = true;
  group.add(bed, water);
  const banks = addBanks(group, oldBank?.material);
  selectable.push(water, banks);

  const updateSurface = animateSurface(water, ripples);
  const setTime = time => updateSurface(time);
  setTime(0);
  scene.add(group);
  const result = {group, water, setTime};
  controllers.set(scene, result);
  return result;
}
