import * as THREE from './vendor/three.module.js';
import {rockRelief} from './surface-pattern.mjs';

// Preserve a true oval: only a small upper-left arc opens into the stream.
const ellipse = new THREE.EllipseCurve(4.25, 2.45, 1.85, 1.25, -2.2, -1.86, true);
const leftBank = new THREE.SplineCurve([
  ...[[1.82,-1.25],[1.94,-.72],[2.23,-.32],[2.52,.03],[2.73,.5],[2.95,1.03]].map(p => new THREE.Vector2(...p)),
  ellipse.getPoint(0),
]);
const rightBank = new THREE.SplineCurve([
  ellipse.getPoint(1),
  ...[[3.48,.51],[3.12,-.04],[2.81,-.45],[2.42,-.86],[2.29,-1.25]].map(p => new THREE.Vector2(...p)),
]);
const shore = new THREE.CurvePath();
shore.add(leftBank); shore.add(ellipse); shore.add(rightBank);
shore.add(new THREE.LineCurve(rightBank.getPoint(1), leftBank.getPoint(0)));
const contour = [...leftBank.getPoints(24).slice(0, -1), ...ellipse.getPoints(128).slice(0, -1), ...rightBank.getPoints(24)];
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

export function waterwayHeight(z) {
  const t = THREE.MathUtils.clamp((z + 1.2) / 1.8, 0, 1);
  return .083 + .117 * (1 - t * t * (3 - 2 * t));
}

function waterGeometry() {
  const geometry = new THREE.ShapeGeometry(new THREE.Shape(waterwayOutline()));
  const positions = geometry.attributes.position, uv = geometry.attributes.uv;
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i), z = positions.getY(i);
    positions.setXYZ(i, x, waterwayHeight(z), z);
    uv.setXY(i, x * .24, z * .24);
  }
  // XY -> XZ reverses the face winding; keep the water normals facing upward.
  const indices = geometry.index.array;
  for (let i = 0; i < indices.length; i += 3) [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]];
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
      // Small ferns in the new channel should not protrude through its surface.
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
  const points = shore.getSpacedPoints(78).slice(0, -1).filter(p => p.y > -1.08).map(p => new THREE.Vector3(p.x, 0, p.y));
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
    const size = point.z < .55 ? .145 : .22;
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
    line.name = `StreamFlow_${i}`; line.frustumCulled = false; group.add(line);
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

export function addConnectedWaterway({scene, pond, basin, selectable}) {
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

  // Open the front of the existing torus, retaining its original transform/material.
  const rim = new THREE.TorusGeometry(.92, .18, 12, 48, Math.PI * 2 - .66);
  rim.rotateZ(Math.PI / 2 + .33);
  basin.geometry.dispose(); basin.geometry = rim;
  const bridge = scene.getObjectByName('DetailedPondBridge');
  if (bridge) {bridge.scale.x = 1.65; bridge.position.x = 4.18 - 4 * 1.65;}
  const setTime = addFlow(group);
  setTime(0);
  scene.add(group);
  const result = {group, water, setTime};
  controllers.set(scene, result);
  return result;
}
