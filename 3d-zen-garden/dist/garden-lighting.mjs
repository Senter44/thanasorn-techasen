import {PointLight} from './vendor/three.module.js';

// Lighting is independent of the page theme, camera, and animation clock.
export function createGardenLighting({scene, renderer, hemisphere, sunlight, fillLight, shadowMaterial}) {
  const lanterns = [];
  const papers = new Map();
  scene.updateMatrixWorld(true);
  scene.traverse(object => {
    const corner = object.name === 'CornerLanternWarmCore';
    if (!object.isMesh || (!corner && object.name !== 'LanternWarmPaper')) return;
    const material = object.material;
    papers.set(material, {emissive: material.emissive.clone(), intensity: material.emissiveIntensity});
    const light = new PointLight(0xffbc70, 0, corner ? 3.2 : 4.5, 2);
    light.name = corner ? 'CornerLanternLight' : 'PavilionLanternLight';
    object.getWorldPosition(light.position);
    light.position.y -= corner ? 0 : .15;
    // Small, finite-range lights avoid extra shadow passes on mobile.
    lanterns.push({light, intensity: corner ? 3.5 : 5});
  });
  for (const {light} of lanterns) scene.add(light);

  function setTimeOfDay(time) {
    const night = time === 'night';
    hemisphere.color.setHex(night ? 0x97adcc : 0xdce8d9);
    hemisphere.groundColor.setHex(night ? 0x152d27 : 0x3e5846);
    hemisphere.intensity = night ? .42 : 1.4;
    sunlight.color.setHex(night ? 0xb6ceef : 0xf1efd9);
    sunlight.intensity = night ? .85 : 2.25;
    fillLight.color.setHex(night ? 0x567b99 : 0xb7d2bd);
    fillLight.intensity = night ? .3 : .48;
    renderer.toneMappingExposure = night ? .9 : 1.02;
    shadowMaterial.opacity = night ? .32 : .19;
    for (const [material, day] of papers) {
      material.emissive.copy(day.emissive);
      if (night) material.emissive.setHex(0xffb561);
      material.emissiveIntensity = night ? 1.6 : day.intensity;
    }
    for (const {light, intensity} of lanterns) {
      light.visible = night;
      light.intensity = night ? intensity : 0;
    }
  }
  setTimeOfDay('day');
  return {setTimeOfDay};
}
