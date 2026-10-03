import {PointLight} from './vendor/three.module.js';

export function toggleGardenTime(time) {
  return time === 'night' ? 'day' : 'night';
}

// Lighting is independent of the page theme, camera, and animation clock.
export function createGardenLighting({scene, renderer, hemisphere, sunlight, fillLight, shadowMaterial}) {
  const lanterns = [];
  const papers = new Map();
  scene.updateMatrixWorld(true);
  scene.traverse(object => {
    if (object.name !== 'LanternWarmPaper' || !object.isMesh) return;
    const material = object.material;
    papers.set(material, {emissive: material.emissive.clone(), intensity: material.emissiveIntensity});
    const light = new PointLight(0xffbc70, 0, 4.5, 2);
    light.name = 'PavilionLanternLight';
    object.getWorldPosition(light.position);
    light.position.y -= .15;
    // Two small unshadowed lights keep the night garden economical on mobile.
    lanterns.push(light);
  });
  for (const light of lanterns) scene.add(light);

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
    for (const light of lanterns) {
      light.visible = night;
      light.intensity = night ? 5 : 0;
    }
  }
  setTimeOfDay('day');
  return {setTimeOfDay};
}
