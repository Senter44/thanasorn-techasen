import * as THREE from './vendor/three.module.js';
import {rockRelief} from './surface-pattern.mjs';
import {fountainCycle} from './garden-math.mjs?v=2';

// One closed oval replaces both the bamboo basin and the lower pond.
const pondCenter = new THREE.Vector2(3.03, .35);
const shore = new THREE.EllipseCurve(pondCenter.x, pondCenter.y, 1.15, 3.25, 0, Math.PI * 2, false, -.34);
const contour = shore.getPoints(128).slice(0, -1);
const controllers = new WeakMap();

export function waterwayOutline() {
  return contour.map(point => point.clone());
}

export function isInWaterway(x, z) {
  let inside = false;
  for (let i = 0, j = contour.length - 1; i < contour.length; j = i++) {
    const a = contour[i], b = contour[j];
    if ((a.y > z) !== (b.y > z) && x < (b.x - a.x) * (z - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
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
  const points = shore.getSpacedPoints(72).slice(0, -1).map(p => new THREE.Vector3(p.x, 0, p.y));
  const rocks = new THREE.InstancedMesh(geometry, material, points.length);
  rocks.name = 'PondConnectedBank';
  rocks.castShadow = rocks.receiveShadow = true;
  rocks.userData.destination = 'contact';
  const moss = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({color: 0x557344, roughness: 1}), Math.ceil(points.length / 3));
  moss.name = 'WaterwayBankMoss'; moss.receiveShadow = true;
  const dummy = new THREE.Object3D();
  const shades = [0x889781, 0x9da48d, 0x7c8978, 0xa3ac95].map(c => new THREE.Color(c));
  let mossCount = 0;
  points.forEach((point, i) => {
    const size = .19;
    const variation = .87 + (i % 5) * .065;
    dummy.position.set(point.x, waterwayHeight(point.z) + .025, point.z);
    dummy.rotation.set(.08 * Math.sin(i), i * 2.39, .08 * Math.cos(i));
    dummy.scale.set(size * variation * 1.12, size * .65, size * variation);
    dummy.updateMatrix(); rocks.setMatrixAt(i, dummy.matrix); rocks.setColorAt(i, shades[i % shades.length]);
    if (i % 3 === 0) {
      dummy.position.y += size * .6;
      dummy.scale.multiply(new THREE.Vector3(.68, .16, .68));
      dummy.updateMatrix(); moss.setMatrixAt(mossCount++, dummy.matrix);
    }
  });
  moss.count = mossCount;
  rocks.instanceMatrix.needsUpdate = moss.instanceMatrix.needsUpdate = true;
  rocks.instanceColor.needsUpdate = true;
  group.add(rocks, moss);
  return rocks;
}

function addFlow(group) {
  const center = new THREE.CatmullRomCurve3([[2.05,-1.12],[2.35,-.55],[2.85,0],[3.15,.48],[3.65,1.3]]
    .map(([x,z]) => new THREE.Vector3(x, 0, z)));
  const lines = Array.from({length: 4}, (_, i) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12 * 3), 3));
    const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({color: 0xd0e5ca, transparent: true, opacity: .2, depthWrite: false}));
    line.name = `StreamFlow_${i}`; line.frustumCulled = false; line.renderOrder = 2; group.add(line);
    return line;
  });
  return time => lines.forEach((line, i) => {
    const phase = ((time * .11 + i / lines.length) % 1 + 1) % 1;
    const positions = line.geometry.attributes.position;
    for (let vertex = 0; vertex < positions.count; vertex++) {
      const point = center.getPoint(phase * .86 + vertex / (positions.count - 1) * .1);
      positions.setXYZ(vertex, point.x + (i % 2 ? .055 : -.055), waterwayHeight(point.z) + .008, point.z);
    }
    positions.needsUpdate = true;
    line.material.opacity = Math.sin(phase * Math.PI) * .27;
  });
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
  const oldMeshes = [];
  scene.traverse(object => {
    if (!object.isMesh) return;
    for (let ancestor = object; ancestor; ancestor = ancestor.parent) {
      if (ancestor.name.startsWith('Pond')) {oldMeshes.push(object); break;}
    }
  });
  const oldBank = oldMeshes.find(object => object !== pond && !/moss/i.test(object.name));
  // Keep the old geometry for normal scene disposal, but remove both circular
  // basin pieces from rendering and picking. The bamboo rig remains untouched.
  oldMeshes.push(basin);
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
  water.name = 'PondConnectedWater'; water.receiveShadow = true; water.userData.destination = 'contact';
  const bedGeometry = water.geometry.clone();
  bedGeometry.translate(0, -.04, 0);
  const bed = new THREE.Mesh(bedGeometry, new THREE.MeshStandardMaterial({color: 0x4d7060, roughness: .95}));
  bed.name = 'WaterwayBed'; bed.receiveShadow = true;
  group.add(bed, water);
  const banks = addBanks(group, oldBank?.material);
  selectable.push(water, banks);

  const bridge = scene.getObjectByName('DetailedPondBridge');
  if (bridge) {bridge.scale.x = .85; bridge.position.x = 3.82 - 4 * .85;}
  const pondDetails = scene.getObjectByName('Focus05_Pond');
  if (pondDetails) {pondDetails.scale.x = .55; pondDetails.position.set(1.57, .06, 0);}
  const updateFlow = addFlow(group);
  const updateSurface = animateSurface(water, ripples);
  const setTime = time => {updateFlow(time); updateSurface(time);};
  setTime(0);
  scene.add(group);
  const result = {group, water, setTime};
  controllers.set(scene, result);
  return result;
}
