import {stationAnchors} from './station-layout.mjs?v=4';
import {waterwayEllipse} from './connected-waterway.mjs?v=9';

// Tuned visually: change these, not the shader text.
export const RAKE_PERIOD = .34;
export const RAKE_RING_WIDTH = 4 * RAKE_PERIOD;
export const RAKE_LINE_WIDTH = .26;
export const RAKE_DEPTH = .22;
const RAKE_POND_GROWTH = .25;
const RAKE_RING_RADIUS = 1.75;
const RAKE_BLEND = .6;

const RIDGE_MATERIAL = 'Fine warm sand ridges';
const SAND_MESH = 'GardenSand';
const CACHE_KEY = 'raked-sand-v1';

const meshMaterials = mesh => Array.isArray(mesh.material) ? mesh.material : [mesh.material];

// The authored ridges are straight and cannot follow the rings. Remove them (hiding
// would not stop the raycaster, so the Projects ridges would still open the panel).
export function removeGlbRakeLines(root) {
  const ridges = [];
  root?.traverse(object => {
    if (object.isMesh && meshMaterials(object).some(material => material?.name === RIDGE_MATERIAL)) ridges.push(object);
  });
  for (const mesh of ridges) {
    mesh.removeFromParent();
    mesh.geometry?.dispose();
  }
}

// GLSL float literals need a decimal point.
const glsl = value => Number.isInteger(value) ? value.toFixed(1) : String(value);
const vec2 = (x, z) => `vec2(${glsl(x)},${glsl(z)})`;

function fragmentFunctions() {
  const pond = waterwayEllipse;
  const [bambooX, , bambooZ] = stationAnchors.about;
  const [stackX, , stackZ] = stationAnchors.projects;
  return `varying vec3 vRakePosition;
varying vec3 vRakeNormal;
const float RAKE_PERIOD=${glsl(RAKE_PERIOD)};
const float RAKE_RING_WIDTH=${glsl(RAKE_RING_WIDTH)};
const float RAKE_LINE_WIDTH=${glsl(RAKE_LINE_WIDTH)};
const float RAKE_DEPTH=${glsl(RAKE_DEPTH)};
// Approximate ellipse distance (k0*(k0-1)/k1), grown to cover the bank stones.
float rakePondDistance(vec2 p){
  vec2 q=p-${vec2(pond.center.x, pond.center.z)};
  q=vec2(${glsl(Math.cos(pond.rotation))}*q.x+${glsl(Math.sin(pond.rotation))}*q.y,${glsl(-Math.sin(pond.rotation))}*q.x+${glsl(Math.cos(pond.rotation))}*q.y);
  vec2 radii=${vec2(pond.radiusX, pond.radiusZ)};
  float k0=length(q/radii);
  float k1=length(q/(radii*radii));
  return k0*(k0-1.)/max(k1,1e-4)-${glsl(RAKE_POND_GROWTH)};
}
float rakeUnion(float a,float b){
  float h=max(${glsl(RAKE_BLEND)}-abs(a-b),0.)/${glsl(RAKE_BLEND)};
  return min(a,b)-h*h*${glsl(RAKE_BLEND)}*.25;
}
float rakeRingDistance(vec2 p){
  float clearing=length(p-${vec2(bambooX, bambooZ)})-${glsl(RAKE_RING_RADIUS)};
  float stack=length(p-${vec2(stackX, stackZ)})-${glsl(RAKE_RING_RADIUS)};
  return rakeUnion(rakeUnion(rakePondDistance(p),clearing),stack);
}
`;
}

// Rings follow the pond, the bamboo clearing and the stone stack; further out the lines run straight along x.
const mapFragment = `#include <map_fragment>
float rakeDistance=rakeRingDistance(vRakePosition.xz);
float rake=rakeDistance<RAKE_RING_WIDTH?rakeDistance:vRakePosition.z;
float rakePhase=rake/RAKE_PERIOD;
float rakeEdge=max(fwidth(rakePhase),1e-4)*.75;
float rakeFade=1.-smoothstep(.22,.5,fwidth(rake)/RAKE_PERIOD);
float rakeTop=smoothstep(.7,.9,normalize(vRakeNormal).y);
float rakeLine=(1.-smoothstep(RAKE_LINE_WIDTH*.5-rakeEdge,RAKE_LINE_WIDTH*.5+rakeEdge,abs(fract(rakePhase)-.5)))*rakeTop;
diffuseColor.rgb*=1.-RAKE_DEPTH*rakeLine*rakeFade;`;

// Run after detailGardenSurfaces, which clones the sand material the shader must go on.
export function applyRakedSand(root) {
  let sand = null;
  root?.traverse(object => {
    if (object.isMesh && object.name === SAND_MESH) sand ??= object;
  });
  const material = sand && (Array.isArray(sand.material) ? sand.material[0] : sand.material);
  if (!material) return null;
  const oldCompile = material.onBeforeCompile, oldKey = material.customProgramCacheKey;
  material.onBeforeCompile = function(shader, renderer) {
    oldCompile.call(this, shader, renderer);
    shader.vertexShader = 'varying vec3 vRakePosition;\nvarying vec3 vRakeNormal;\n' + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvRakePosition=(modelMatrix*vec4(position,1.)).xyz;\nvRakeNormal=mat3(modelMatrix)*normal;');
    shader.fragmentShader = fragmentFunctions() + shader.fragmentShader.replace('#include <map_fragment>', mapFragment);
  };
  material.customProgramCacheKey = () => `${oldKey.call(material)}:${CACHE_KEY}`;
  material.needsUpdate = true;
  return sand;
}
