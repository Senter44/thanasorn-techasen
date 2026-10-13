import test from 'node:test';
import assert from 'node:assert/strict';
import {createInitialParticles, inspectParticleLoad, fluidPointToModel, createFluidSolver} from '../dist/fluid/solver.mjs';
import {BambooGeometry} from '../dist/fluid/geometry.mjs';
import {ShishiMechanism} from '../dist/fluid/mechanism.mjs';

test('particle positions fit the domain and the real bamboo model coordinates', () => {
  const data = createInitialParticles();
  assert.equal(data.length, 2048 * 20);
  for (let i = 0; i < 2048; i++) {
    const p = [...data.slice(i * 20, i * 20 + 3)];
    assert.ok(p.every((n, axis) => Number.isFinite(n) && n >= 2 && n < BambooGeometry.grid[axis] - 3));
  }
  assert.deepEqual(fluidPointToModel(42, 36, 18), [42, 18, -28], 'same hinge as the GLB');
  const load = inspectParticleLoad(data, -.3);
  assert.ok(load.inside > 0 && load.inside < 100, 'start partly filled rather than instantly tipping');
  assert.equal(load.total, 2048);
  assert.throws(() => createInitialParticles(20000), /capacity/);
});

test('water load measures live particle torque and rejects corrupt positions', () => {
  const data = new Float32Array(40);
  const [x,y,z] = BambooGeometry.toWorld([5, -2, 0], -.3);
  data.set([x,y+8,z]); data.set([28, 5, 18],20);
  const load = inspectParticleLoad(data, -.3);
  assert.equal(load.inside,1);
  assert.ok(load.moment > 10);
  assert.equal(load.pool,1);
  data[0] = NaN;
  assert.throws(() => inspectParticleLoad(data,0), /unstable/);
});

test('the original mechanism tips from water weight, not a repeating timer', () => {
  const dry = new ShishiMechanism();
  for (let i=0;i<600;i++) dry.step(1/60,0,0);
  assert.equal(dry.angle,dry.rest);
  for (let i=0;i<180;i++) dry.step(1/60,300,4000);
  assert.ok(dry.angle > .5);
  for (let i=0;i<600;i++) dry.step(1/60,0,0);
  assert.equal(dry.angle,dry.rest);
  assert.equal(dry.cycles,1);
});

function fakeGpu({error=null}={}) {
  globalThis.GPUBufferUsage={COPY_DST:1,COPY_SRC:2,UNIFORM:4,STORAGE:8,MAP_READ:16};
  globalThis.GPUMapMode={READ:1};
  const buffers=[]; let submissions=0, destroyed=false;
  const device={
    lost:new Promise(()=>{}), addEventListener(){}, removeEventListener(){},
    pushErrorScope(){}, async popErrorScope(){return error;},
    createBuffer({size}){const b={size,data:new ArrayBuffer(size),destroyed:false,async mapAsync(){},getMappedRange(){return this.data;},unmap(){},destroy(){this.destroyed=true;}};buffers.push(b);return b;},
    createShaderModule(){return {};},
    createComputePipeline(){return {getBindGroupLayout(){return {};}};},createBindGroup(){return {};},
    createCommandEncoder(){return {beginComputePass(){return {setPipeline(){},setBindGroup(){},dispatchWorkgroups(){},end(){}};},copyBufferToBuffer(a,ao,b,bo,size){new Uint8Array(b.data,bo,size).set(new Uint8Array(a.data,ao,size));},finish(){return {};}};},
    queue:{writeBuffer(b,offset,data){new Uint8Array(b.data,offset,data.byteLength).set(new Uint8Array(data.buffer,data.byteOffset,data.byteLength));},submit(){submissions++;}},
    destroy(){destroyed=true;},
  };
  return {gpu:{async requestAdapter(){return {async requestDevice(){return device;}};}},device,buffers,get submissions(){return submissions;},get destroyed(){return destroyed;}};
}

test('GPU bridge transfers particle state, preserves pause, and disposes buffers', async () => {
  const fake=fakeGpu();
  const solver=await createFluidSolver({gpu:fake.gpu,loadShader:async()=>''});
  assert.equal(await solver.advance(0),null);
  assert.equal(fake.submissions,0);
  const frame=await solver.advance(1/30);
  assert.equal(frame.particles.length,2048*20);
  assert.equal(frame.total,2048);
  assert.ok(Number.isFinite(frame.angle));
  assert.equal(fake.submissions,1);
  assert.equal(await solver.advance(0),null);
  solver.dispose(); solver.dispose();
  assert.ok(fake.destroyed && fake.buffers.every(b=>b.destroyed));
  assert.equal(await solver.advance(.05),null);
});

test('unsupported GPUs and missing shaders fail explicitly', async () => {
  await assert.rejects(createFluidSolver({gpu:null}),/WebGPU/);
  await assert.rejects(createFluidSolver({gpu:{requestAdapter:async()=>null}}),/adapter/);
  const fake=fakeGpu();
  await assert.rejects(createFluidSolver({gpu:fake.gpu,loadShader:async()=>{throw new Error('missing shader');}}),/missing shader/);
  assert.equal(fake.destroyed,true);
  const invalid=fakeGpu({error:{message:'invalid shader'}});
  await assert.rejects(createFluidSolver({gpu:invalid.gpu,loadShader:async()=>''}),/invalid shader/);
  assert.equal(invalid.destroyed,true);
});

test('default shader loader uses local URLs and reports HTTP errors without leaking the GPU', async t => {
  const requested=[];
  t.mock.method(globalThis,'fetch',async url=>{requested.push(url);return {ok:true,text:async()=>''};});
  const fake=fakeGpu();
  const solver=await createFluidSolver({gpu:fake.gpu});
  assert.equal(requested.length,7);
  assert.ok(requested.every(url=>url.pathname.endsWith('.wgsl') && url.pathname.includes('/dist/fluid/')));
  assert.equal(await solver.advance(.001),null,'tiny frames accumulate without submitting an empty pass');
  solver.dispose();
  t.mock.method(globalThis,'fetch',async()=>({ok:false,status:404}));
  const missing=fakeGpu();
  await assert.rejects(createFluidSolver({gpu:missing.gpu}),/could not load \(404\)/);
  assert.equal(missing.destroyed,true);
});
