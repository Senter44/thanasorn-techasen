import * as THREE from './vendor/three.module.js';

const patternFiles = ['rose_granite_albedo_v1.jpg', 'golden_sandstone_albedo_v1.jpg'];

// Grade only these albedo samples: preserve grain/vein contrast and the
// original bump maps, while the material's sage/sand tone ties them to the garden.
const mutedMapFragment = THREE.ShaderChunk.map_fragment.replace(
  'diffuseColor *= sampledDiffuseColor;',
  `float stoneLuminance = dot(sampledDiffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  sampledDiffuseColor.rgb = mix(vec3(stoneLuminance), sampledDiffuseColor.rgb, 0.1);
  diffuseColor *= sampledDiffuseColor;`,
);

export async function applyStackStonePatterns(root, loadTexture = url => new THREE.TextureLoader().loadAsync(url)) {
  const stones = [];
  root.traverse(object => {
    const match = /^ProjectsStackStone_(\d+)$/.exec(object.name);
    if (object.isMesh && match) stones.push({object, index: Number(match[1])});
  });
  if (!stones.length) return;

  const results = await Promise.allSettled(patternFiles.map(async file =>
    loadTexture(new URL(`./assets/materials/${file}`, import.meta.url).href)));
  const failed = results.find(result => result.status === 'rejected');
  if (failed) {
    for (const result of results) if (result.status === 'fulfilled') result.value.dispose();
    throw failed.reason;
  }

  const patterns = results.map(({value: color}) => {
    color.colorSpace = THREE.SRGBColorSpace;
    color.wrapS = color.wrapT = THREE.RepeatWrapping;
    // A cropped patch enlarges the mineral clusters instead of squeezing an
    // entire slab around each pebble, where mipmaps would blur it to one color.
    color.repeat.set(.6, .7);
    color.offset.set(.17, .12);
    color.anisotropy = 4;
    color.needsUpdate = true;
    const relief = color.clone();
    relief.colorSpace = THREE.NoColorSpace;
    relief.needsUpdate = true;
    return {color, relief};
  });

  const replacedGrain = new Set();
  for (const {object, index} of stones) {
    const material = object.material;
    const pattern = patterns[index % patterns.length];
    if (material.map?.isDataTexture) replacedGrain.add(material.map);
    material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', mutedMapFragment);
    };
    material.customProgramCacheKey = () => 'garden-stone-muted-v1';
    material.map = pattern.color;
    material.normalMap = null;
    material.bumpMap = pattern.relief;
    material.bumpScale = index % 2 ? .018 : .025;
    material.roughness = .94;
    material.needsUpdate = true;
  }
  for (const texture of replacedGrain) texture.dispose();
}
