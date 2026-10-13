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
  const solver = {initial, advance(){advances++;return new Promise(resolve=>{complete=resolve;});},dispose(){disposed++;}};
  const frames=[],errors=[];
  return {scene,bambooRoot,solver,frames,errors,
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
