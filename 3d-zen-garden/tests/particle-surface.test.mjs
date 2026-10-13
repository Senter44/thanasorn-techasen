import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.js';
import {createParticleWater} from '../dist/particle-water.mjs';
import {createInitialParticles, inspectParticleLoad, fluidPointToModel} from '../dist/fluid/solver.mjs';

const settle = () => new Promise(resolve => setImmediate(resolve));
function fixture() {
  const scene = new THREE.Scene(), bambooRoot = new THREE.Group();
  bambooRoot.rotation.set(Math.PI/2,0,0); bambooRoot.scale.setScalar(.07);
  bambooRoot.position.set(.06,.13,-3.26); scene.add(bambooRoot);
  const initial = createInitialParticles();
  let complete, advances=0, disposed=0, onLost;
  const deltas=[];
  const solver = {initial, advance(delta){advances++;deltas.push(delta);return new Promise(resolve=>{complete=resolve;});},dispose(){disposed++;}};
  const frames=[],errors=[];
  return {scene,bambooRoot,solver,frames,errors,deltas,
    get advances(){return advances;},get disposed(){return disposed;},
    resolve(){complete({particles:initial,angle:.2,phase:'Tipping',cycles:1,time:1,...inspectParticleLoad(initial,.2)});},
    lose(){onLost(new Error('lost GPU'));},
    options:{scene,bambooRoot,waterHeight:.14,onError:error=>errors.push(error),onFrame:frame=>frames.push(frame),
      createSolver:async options=>{onLost=options.onLost;return solver;}},
  };
}

test('particle surface aligns with the model, merges particles, and freezes late readbacks during pause', async () => {
  const f=fixture(), controller=await createParticleWater(f.options);
  const group=f.scene.getObjectByName('LiveParticleFountain'), surface=group.children[0];
  const modelPoint=new THREE.Vector3(...fluidPointToModel(42,36,18)).applyMatrix4(f.bambooRoot.matrixWorld);
  assert.ok(modelPoint.distanceTo(new THREE.Vector3(42,36,18).applyMatrix4(group.matrix))<1e-8);
  assert.ok(surface.count>0, 'the particles create a combined triangle surface');
  assert.ok([...surface.geometry.attributes.position.array.slice(0,surface.count*3)].every(Number.isFinite));
  assert.ok(f.frames[0].visible>0 && f.frames[0].visible<2048, 'submerged reservoir does not cover the ellipse');
  controller.step(0); controller.step(.01); assert.equal(f.advances,0);
  controller.step(.025); controller.step(.05); assert.equal(f.advances,1, 'no overlapping GPU readback');
  f.resolve(); await settle();
  controller.present(false); controller.step(.05);
  assert.equal(controller.angle,-.3); assert.equal(f.advances,1);
  controller.present(true); assert.equal(controller.angle,.2); assert.equal(f.frames.length,2);
  controller.present(true); assert.equal(f.frames.length,2);
  let geometryDisposed=false,materialDisposed=false;
  surface.geometry.addEventListener('dispose',()=>{geometryDisposed=true;});
  surface.material.addEventListener('dispose',()=>{materialDisposed=true;});
  controller.step(.05);controller.dispose();controller.dispose();f.resolve();await settle();
  controller.step(.05);controller.present(true);f.lose();
  assert.equal(f.advances,2);assert.equal(f.disposed,1);assert.equal(f.frames.length,2);
  assert.equal(group.parent,null);assert.ok(geometryDisposed&&materialDisposed);assert.equal(f.errors.length,0);
});

test('water catches up after a delayed GPU readback without discarding elapsed time',async()=>{
  const f=fixture(),controller=await createParticleWater(f.options);
  controller.step(.04);controller.step(.04);controller.step(.04);
  assert.equal(f.advances,1,'only one GPU readback can be in flight');
  f.resolve();await settle();controller.present(true);
  controller.step(.01);
  f.resolve();await settle();controller.present(true);
  controller.step(.01);
  assert.equal(f.advances,3,'remaining time must survive the per-submission budget');
  assert.ok(Math.abs(f.deltas.reduce((a,b)=>a+b,0)-.14)<1e-8,'simulation keeps up with the elapsed .14 seconds');
  assert.ok(f.deltas.every(dt=>dt<=.05),'individual physics batches remain bounded');
  controller.dispose();f.resolve();await settle();
});

test('a long stall cannot create unbounded catch-up work',async()=>{
  const f=fixture(),controller=await createParticleWater(f.options);
  controller.step(10);
  for(let i=0;i<6;i++){
    f.resolve();await settle();controller.present(true);controller.step(.001);
  }
  assert.ok(f.deltas.every(dt=>dt<=.05),'never send a giant time step to the physics solver');
  assert.ok(f.deltas.reduce((a,b)=>a+b,0)<=.26,'drop excessive stall time instead of replaying seconds of work');
  controller.dispose();
});

test('losing the GPU during initialization rejects and releases the solver', async () => {
  const f=fixture();
  await assert.rejects(createParticleWater({...f.options,createSolver:async ({onLost})=>{onLost(new Error('lost during startup'));return f.solver;}}),/lost during startup/);
  assert.equal(f.disposed,1);assert.equal(f.scene.children.length,1);
});

test('an invalid initial surface releases all resources', async () => {
  const f=fixture();f.solver.initial[0]=NaN;
  await assert.rejects(createParticleWater(f.options),/unstable/);
  assert.equal(f.disposed,1);assert.equal(f.scene.children.length,1);
});

test('runtime GPU loss removes particle water before the fallback is shown', async () => {
  const f=fixture(),controller=await createParticleWater(f.options);
  f.lose();controller.step(.05);
  assert.equal(f.disposed,1);assert.equal(f.errors.length,1);assert.equal(f.scene.children.length,1);
  assert.equal(f.advances,0);
});

test('rejected readback reports the failure and removes its surface', async () => {
  const f=fixture();f.solver.advance=async()=>{throw new Error('readback failed');};
  const controller=await createParticleWater(f.options);controller.step(.05);await settle();
  assert.equal(f.errors[0].message,'readback failed');assert.equal(f.disposed,1);
});

test('falling water disturbs only the pond near the bamboo, then settles without timer-driven rings', async () => {
  const f=fixture();
  const geometry=new THREE.PlaneGeometry(3,7,60,140);geometry.rotateX(-Math.PI/2);geometry.translate(3.03,.14,.35);
  const pondWater=new THREE.Mesh(geometry,new THREE.MeshPhysicalMaterial());f.scene.add(pondWater);
  const before=geometry.attributes.position.array.slice();
  f.solver.initial.set([28.43,12,18]);
  const controller=await createParticleWater({...f.options,pondWater});
  const dropped=f.solver.initial.slice();dropped.set([28.43,7,18]);
  f.solver.advance=async()=>({particles:dropped,angle:.5,phase:'Tipping',cycles:0,time:.05,...inspectParticleLoad(dropped,.5)});
  controller.step(.05);await settle();controller.present(true,.05);
  const positions=geometry.attributes.position;
  let changed=0;
  for(let i=0;i<positions.count;i++) {
    const amount=Math.abs(positions.getY(i)-before[i*3+1]);
    if(Math.hypot(positions.getX(i)-2.05,positions.getZ(i)+2)>1.2)assert.equal(amount,0,'the rest of the ellipse is unchanged');
    if(amount>1e-5)changed++;
  }
  assert.ok(changed>5,'water must react to the particles hitting it');
  assert.ok([...geometry.attributes.normal.array].every(Number.isFinite));
  const frozen=positions.array.slice();controller.present(false,.05);
  assert.deepEqual(positions.array,frozen,'Pause also stops waves in the pool');
  for(let i=0;i<600;i++)controller.present(true,1/60);
  const max=Math.max(...Array.from({length:positions.count},(_,i)=>Math.abs(positions.getY(i)-before[i*3+1])));
  assert.ok(max<.001,'water settles after the pour ends');
  controller.dispose();assert.deepEqual(positions.array,before,'failure/disposal restores the calm pond');
});

test('a reflection error uses the fountain fallback instead of stopping the garden render loop', async () => {
  const f=fixture(),pondWater=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.MeshPhysicalMaterial());
  f.scene.add(pondWater);
  const controller=await createParticleWater({...f.options,pondWater});
  controller.setTimeOfDay('night');
  const renderer={shadowMap:{autoUpdate:false,needsUpdate:true},getRenderTarget(){throw new Error('graphics unavailable');}};
  assert.doesNotThrow(()=>controller.renderReflection(renderer));
  assert.equal(f.errors[0].message,'graphics unavailable');assert.equal(f.disposed,1);
});

test('Shishi-odoshi water inherits the pond color instead of using a pale standalone tint',async()=>{
  const f=fixture();
  const pondWater=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.MeshPhysicalMaterial({color:0x77aa98,transparent:true,opacity:.9}));
  f.scene.add(pondWater);
  const controller=await createParticleWater({...f.options,pondWater});
  const material=f.scene.getObjectByName('ShishiParticleWater').material;
  assert.ok(material.color.equals(pondWater.material.color),'stream and pond share their base green');
  assert.notEqual(material.color,pondWater.material.color,'the stream must not mutate the pond material');
  assert.equal(material.opacity,pondWater.material.opacity);
  controller.setTimeOfDay('night');assert.ok(material.color.equals(pondWater.material.color));
  controller.dispose();
});
