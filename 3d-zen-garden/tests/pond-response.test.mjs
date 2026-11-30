import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from '../dist/vendor/three.module.js';
import {createPondResponse,createPondReflection} from '../dist/pond-response.mjs?v=5';

const SIZE=67,MID=33*SIZE+33,HEIGHT_LIMIT=.05,VELOCITY_LIMIT=1.2,SLICE=20;

function fixture() {
  const scene=new THREE.Scene();
  const geometry=new THREE.PlaneGeometry(2.3,2.3,48,48);geometry.rotateX(-Math.PI/2);geometry.translate(-4.95,.14,2.7);
  const water=new THREE.Mesh(geometry,new THREE.MeshPhysicalMaterial());scene.add(water);
  const hidden=new THREE.Group();scene.add(hidden);
  return {scene,water,center:new THREE.Vector3(-4.95,.14,2.7),hidden:[hidden]};
}
function fakeRenderer(shouldThrow=false) {
  const original={name:'original'},frames=[];
  let target=original,face=2,mip=1;
  return {original,frames,coordinateSystem:THREE.WebGLCoordinateSystem,xr:{enabled:true},shadowMap:{autoUpdate:true,needsUpdate:true},
    getRenderTarget:()=>target,getActiveCubeFace:()=>face,getActiveMipmapLevel:()=>mip,
    setRenderTarget(value,f=0,m=0){target=value;face=f;mip=m;},
    render(scene){frames.push(scene.background.getHex());if(shouldThrow)throw new Error('capture failed');},
  };
}
const source=name=>readFileSync(new URL(`../dist/${name}`,import.meta.url),'utf8');
const heights=pool=>Array.from(pool.waves.texture.image.data,THREE.DataUtils.fromHalfFloat);
const peak=values=>values.reduce((m,v)=>Math.max(m,Math.abs(v)),0);
// Two observations, one above and one below the surface, make one landing particle.
function land(pool,time,x=-4.95,z=2.7) {
  const particles=new Float32Array(SLICE),matrix=new THREE.Matrix4();
  particles.set([x,.3,z]);pool.observe(particles,matrix,time);
  particles[1]=.05;pool.observe(particles,matrix,time+.05);
}
function compile(material) {
  const shader={uniforms:{},vertexShader:THREE.ShaderLib.physical.vertexShader,fragmentShader:THREE.ShaderLib.physical.fragmentShader};
  material.onBeforeCompile(shader,{});return shader;
}

test('the local pool is still without impacts and ignores recycled or out-of-pond particles',()=>{
  const f=fixture(),pool=createPondResponse(f);
  const particles=new Float32Array(60);particles.set([-4.95,.05,2.7]);particles.set([20,2,-2],20);particles.set([-4.95,2,-2],40);
  pool.observe(particles,new THREE.Matrix4(),0);
  particles[1]=2;particles[21]=-.1;particles[41]=-.1;
  pool.observe(particles,new THREE.Matrix4(),.05);
  assert.equal(pool.impacts,0,'recycling upward does not make a splash');
  const version=pool.waves.texture.version;
  pool.step(NaN);pool.step(0);pool.step(-1);
  for(let i=0;i<60;i++)pool.step(1/60);
  assert.equal(pool.amplitude,0);assert.equal(peak(heights(pool)),0);assert.equal(pool.impacts,0);
  assert.equal(pool.waves.texture.version,version,'a calm pond uploads nothing');
  pool.dispose();pool.dispose();pool.step(.05);assert.equal(peak(heights(pool)),0);
});

test('a landing particle disturbs the field at the landing spot and nowhere outside the pond',()=>{
  const f=fixture(),pool=createPondResponse(f);
  land(pool,0);pool.step(1/60);
  assert.equal(pool.impacts,1);
  const h=heights(pool);
  assert.ok(Math.abs(h[MID])>0,'the landing cell moves');
  assert.ok(pool.amplitude>0);assert.equal(h[0],0,'a grid corner outside the pond stays flat');
  assert.equal(h[h.length-1],0);
  pool.dispose();
});

test('waves spread to cells that received no direct impulse',()=>{
  const f=fixture(),pool=createPondResponse(f),far=MID+8;
  land(pool,0);pool.step(1/60);
  assert.equal(heights(pool)[far],0,'eight cells away is outside the impulse');
  for(let i=0;i<90;i++)pool.step(1/60);
  assert.notEqual(heights(pool)[far],0,'the simulation carries the disturbance outward');
  pool.dispose();
});

test('a steady pour keeps moving instead of settling into a static dent, and relaxes once it stops',()=>{
  const f=fixture(),pool=createPondResponse(f);
  let previous=heights(pool),changing=0,dent=0;
  for(let i=0;i<360;i++) {
    // The pour wanders a few cells around the landing spot, as the real stream does.
    land(pool,i/60,-4.95+((i*7)%11-5)*.03,2.7+((i*5)%9-4)*.03);pool.step(1/60);
    const h=heights(pool);
    if(i>=330){
      changing+=h.some((v,c)=>v!==previous[c])?1:0;
      let area=0;for(let dz=-3;dz<=3;dz++)for(let dx=-3;dx<=3;dx++)area+=Math.abs(h[MID+dz*SIZE+dx]);
      dent=Math.max(dent,area/49);
    }
    previous=h;
  }
  assert.equal(changing,30,'the field keeps changing every frame of the pour');
  // Without the restoring term the dent keeps deepening (mean about .019); with it the dent stays shallow (about .007).
  assert.ok(dent<HEIGHT_LIMIT*.25,'the landing area does not fill into one deep static dent');
  const stopped=peak(previous);
  for(let i=0;i<180;i++)pool.step(1/60);
  assert.ok(peak(heights(pool))<stopped*.25,'heights fall back toward zero when the pour ends');
  pool.dispose();
});

test('heights and velocities stay finite and inside their limits during a long heavy pour',()=>{
  const f=fixture(),pool=createPondResponse(f);
  let previous=heights(pool),worstRate=0;
  for(let i=0;i<600;i++) {
    for(let k=0;k<4;k++)land(pool,i/60+k*1e-3,-4.95+(k-1.5)*.04,2.7+(i%7-3)*.03);
    pool.step(1/60);
    const h=heights(pool);
    assert.ok(h.every(Number.isFinite),'every height is finite');
    assert.ok(peak(h)<=HEIGHT_LIMIT*1.001,'heights respect the limit');
    assert.ok(pool.amplitude<=HEIGHT_LIMIT*1.001);
    for(let c=0;c<h.length;c++)worstRate=Math.max(worstRate,Math.abs(h[c]-previous[c])*60);
    previous=h;
  }
  assert.ok(worstRate<=VELOCITY_LIMIT*1.05,'height changes imply velocities within the limit');
  pool.dispose();
});

test('the pond settles and sleeps: the field is zero and further steps upload nothing',()=>{
  const f=fixture(),pool=createPondResponse(f);
  land(pool,0);pool.step(1/60);assert.ok(peak(heights(pool))>0);
  for(let i=0;i<1800;i++)pool.step(1/60);
  assert.equal(peak(heights(pool)),0);assert.equal(pool.amplitude,0);
  const version=pool.waves.texture.version;
  pool.step(.05);pool.step(1/60);
  assert.equal(pool.waves.texture.version,version,'asleep means no texture uploads');
  land(pool,40);assert.equal(pool.waves.texture.version,version,'observing alone never uploads');
  pool.step(1/60);assert.ok(pool.waves.texture.version>version,'a later pour wakes the pond');
  pool.dispose();
});

test('without step calls the waves hold still, as when the garden is paused',()=>{
  const f=fixture(),pool=createPondResponse(f);
  land(pool,0);pool.step(1/60);
  const frozen=heights(pool),version=pool.waves.texture.version;
  land(pool,1);
  assert.deepEqual(heights(pool),frozen);assert.equal(pool.waves.texture.version,version);
  pool.dispose();
});

test('the water mesh is never displaced and its normals are never recomputed',()=>{
  const f=fixture(),geometry=f.water.geometry,pool=createPondResponse(f);
  const positions=geometry.attributes.position.array.slice(),normals=geometry.attributes.normal.array.slice();
  const version=geometry.attributes.position.version;
  let recomputed=0;const original=geometry.computeVertexNormals;
  geometry.computeVertexNormals=function(){recomputed++;return original.call(this);};
  for(let i=0;i<120;i++){land(pool,i/60);land(pool,i/60,2.2,-1.9);pool.step(1/60);}
  assert.ok(pool.amplitude>0,'the pour really did make waves');
  assert.deepEqual(geometry.attributes.position.array,positions);
  assert.deepEqual(geometry.attributes.normal.array,normals);
  assert.equal(geometry.attributes.position.version,version);assert.equal(recomputed,0);
  pool.dispose();assert.deepEqual(geometry.attributes.position.array,positions);assert.equal(recomputed,0);
});

test('the height texture is a linear half-float red texture matching waves.size and is disposed',()=>{
  const f=fixture(),pool=createPondResponse(f),{texture,size,radius,spacing}=pool.waves;
  assert.ok(texture instanceof THREE.DataTexture);assert.ok(texture.image.data instanceof Uint16Array);
  assert.equal(texture.format,THREE.RedFormat);assert.equal(texture.type,THREE.HalfFloatType);
  assert.equal(texture.magFilter,THREE.LinearFilter);assert.equal(texture.minFilter,THREE.LinearFilter);
  assert.equal(texture.image.width,size);assert.equal(texture.image.height,size);
  assert.equal(texture.image.data.length,size*size);assert.equal(size,SIZE);assert.equal(radius,1.6);
  assert.ok(Math.abs(spacing-radius*2/(size-1))<1e-12);
  let disposed=0;texture.addEventListener('dispose',()=>{disposed++;});
  pool.dispose();pool.dispose();assert.equal(disposed,1);
});

test('water shader lights the simulated heights per pixel without replacing distant pond shading',()=>{
  const f=fixture(),oldCompile=f.water.material.onBeforeCompile,oldKey=f.water.material.customProgramCacheKey;
  const pool=createPondResponse(f),reflection=createPondReflection({...f,waves:pool.waves});
  const shader=compile(f.water.material);
  assert.equal(shader.uniforms.pondReflection.value,reflection.texture);
  assert.equal(shader.uniforms.pondWaves.value,pool.waves.texture);
  assert.deepEqual(shader.uniforms.pondCenter.value.toArray(),[-4.95,2.7]);
  assert.doesNotMatch(shader.fragmentShader,/diffuseColor.rgb=mix\(diffuseColor.rgb,vec3/,'no independent tint for the bamboo pool');
  assert.match(shader.fragmentShader,/pondReflected=.*pondTint/,'reflections retain the same water hue');
  assert.match(shader.fragmentShader,/mix\(normal,nonPerturbedNormal,pondInfluence/);
  assert.match(shader.fragmentShader,/texture2D\(pondWaves/,'the simulated heights are sampled');
  assert.match(shader.fragmentShader,/normal=normalize\(normal\+.*pondSlope/,'the normal is perturbed from the height slopes');
  assert.match(shader.fragmentShader,/outgoingLight\*=clamp\(.*pondSlope.*,\.6,1\.8\)/,'the light factor is clamped on both sides');
  assert.match(shader.vertexShader,/vPondPosition=\(modelMatrix/);
  assert.match(f.water.material.customProgramCacheKey(),/local-pond-reflection-v3/);
  reflection.dispose();reflection.dispose();
  assert.equal(f.water.material.onBeforeCompile,oldCompile);assert.equal(f.water.material.customProgramCacheKey,oldKey);
  pool.dispose();
});

test('the wave path has no scripted rings, timers, or preview hooks',()=>{
  const code=source('pond-response.mjs');
  assert.doesNotMatch(code,/RingGeometry/);assert.doesNotMatch(code,/fountainCycle/);
  assert.doesNotMatch(code,/__waveTune/);assert.doesNotMatch(code,/setTimeout|setInterval|performance\.now/);
  assert.doesNotMatch(code,/computeVertexNormals/);assert.doesNotMatch(code,/setY\(/);
});

test('particle-water hands the simulated waves to the reflection shader',()=>{
  const code=source('particle-water.mjs');
  assert.ok(code.includes('pool=createPondResponse({water:pondWater,center});'));
  assert.ok(code.includes('reflection=createPondReflection({scene,water:pondWater,center,waves:pool.waves,hidden:[group]});'));
  assert.ok(code.includes('surface.update();current=frame;'));
  assert.ok(code.includes('./pond-response.mjs?v=6'));
});

test('reflection captures only on initialization and day/night change, restoring scene and renderer state',()=>{
  const f=fixture(),reflection=createPondReflection(f),renderer=fakeRenderer();
  f.hidden[0].visible=false;
  reflection.capture(renderer);reflection.capture(renderer);
  assert.equal(renderer.frames.length,6);assert.equal(renderer.frames[0],0xcbd9c5);
  assert.equal(f.scene.background,null);assert.equal(f.water.visible,true);assert.equal(f.hidden[0].visible,false);
  assert.equal(renderer.getRenderTarget(),renderer.original);assert.equal(renderer.xr.enabled,true);
  assert.deepEqual(renderer.shadowMap,{autoUpdate:true,needsUpdate:true});
  reflection.setTimeOfDay('night');reflection.capture(renderer);
  assert.equal(renderer.frames.length,12);assert.equal(renderer.frames[6],0x172b38);
  reflection.dispose();reflection.setTimeOfDay('day');reflection.capture(renderer);assert.equal(renderer.frames.length,12);
});

test('a failed reflection capture cannot leave the garden rendering into a cube face',()=>{
  const f=fixture(),reflection=createPondReflection(f),renderer=fakeRenderer(true);
  assert.throws(()=>reflection.capture(renderer),/capture failed/);
  assert.equal(renderer.getRenderTarget(),renderer.original);
  assert.equal(renderer.xr.enabled,true);assert.equal(f.scene.background,null);assert.equal(f.water.visible,true);
  assert.deepEqual(renderer.shadowMap,{autoUpdate:true,needsUpdate:true});reflection.dispose();
});
