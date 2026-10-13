import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.js';
import {createPondResponse,createPondReflection} from '../dist/pond-response.mjs?v=2';

function fixture() {
  const scene=new THREE.Scene();
  const geometry=new THREE.PlaneGeometry(2.3,2.3,48,48);geometry.rotateX(-Math.PI/2);geometry.translate(2.05,.14,-2);
  const water=new THREE.Mesh(geometry,new THREE.MeshPhysicalMaterial());scene.add(water);
  const hidden=new THREE.Group();scene.add(hidden);
  return {scene,water,center:new THREE.Vector3(2.05,.14,-2),hidden:[hidden]};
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

test('the local pool is still without impacts and ignores recycled or out-of-pond particles',()=>{
  const f=fixture(),pool=createPondResponse(f),positions=f.water.geometry.attributes.position,before=positions.array.slice();
  const particles=new Float32Array(60);particles.set([2.05,.05,-2]);particles.set([20,2,-2],20);particles.set([2.05,2,2],40);
  pool.observe(particles,new THREE.Matrix4(),0);
  particles[1]=2;particles[21]=-.1;particles[41]=-.1;
  pool.observe(particles,new THREE.Matrix4(),.05);
  assert.equal(pool.impacts,0,'recycling upward does not make a splash');
  pool.step(NaN);pool.step(0);pool.step(-1);
  for(let i=0;i<60;i++)pool.step(1/60);
  assert.equal(pool.amplitude,0);assert.deepEqual(positions.array,before);
  pool.dispose();pool.dispose();pool.step(.05);assert.deepEqual(positions.array,before);
});

test('water shader localizes reflections and wave normals without replacing distant pond shading',()=>{
  const f=fixture(),oldCompile=f.water.material.onBeforeCompile,reflection=createPondReflection(f);
  const shader={uniforms:{},vertexShader:THREE.ShaderLib.physical.vertexShader,fragmentShader:THREE.ShaderLib.physical.fragmentShader};
  f.water.material.onBeforeCompile(shader,{});
  assert.equal(shader.uniforms.pondReflection.value,reflection.texture);
  assert.deepEqual(shader.uniforms.pondCenter.value.toArray(),[2.05,-2]);
  assert.doesNotMatch(shader.fragmentShader,/diffuseColor.rgb=mix\(diffuseColor.rgb,vec3/,'no independent tint for the bamboo pool');
  assert.match(shader.fragmentShader,/pondReflected=.*pondTint/,'reflections retain the same water hue');
  assert.match(shader.fragmentShader,/mix\(normal,nonPerturbedNormal,pondInfluence/);
  assert.match(shader.vertexShader,/vPondPosition=\(modelMatrix/);
  assert.match(f.water.material.customProgramCacheKey(),/local-pond-reflection/);
  reflection.dispose();reflection.dispose();assert.equal(f.water.material.onBeforeCompile,oldCompile);
});

test('calm water skips geometry work, wakes on impacts, and sleeps again after settling',()=>{
  const f=fixture(),pool=createPondResponse(f),positions=f.water.geometry.attributes.position;
  const initialVersion=positions.version;
  for(let i=0;i<30;i++)pool.step(1/60);
  assert.equal(positions.version,initialVersion,'no vertex uploads while the pool is calm');
  const particles=new Float32Array(20),matrix=new THREE.Matrix4();
  particles.set([2.05,.3,-2]);pool.observe(particles,matrix,0);
  particles[1]=.05;pool.observe(particles,matrix,.05);pool.step(.05);
  assert.ok(pool.amplitude>0,'falling water wakes the wave field');
  for(let i=0;i<900;i++)pool.step(1/60);
  const settledVersion=positions.version;
  assert.equal(pool.amplitude,0);
  pool.step(.05);assert.equal(positions.version,settledVersion,'settled waves stop recalculating normals');
  particles[1]=.3;pool.observe(particles,matrix,15.1);
  particles[1]=.05;pool.observe(particles,matrix,15.15);pool.step(.05);
  assert.ok(pool.amplitude>0,'a later pour still wakes the water');
  pool.dispose();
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
