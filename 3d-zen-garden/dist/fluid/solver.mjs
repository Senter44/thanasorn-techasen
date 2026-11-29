// Adapted from water-glass-animation's Splash MLS-MPM bamboo simulation.
// Original solver license: ../bamboo-3d/SPLASH-LICENSE.txt. See README.md here.
import {BambooGeometry as geometry} from './geometry.mjs?v=2';
import {ShishiMechanism} from './mechanism.mjs?v=2';

export const particleCount = 2048;
export const feederFlow=.104*geometry.scale**1.3;
const lift = 8; // Extra grid padding below the real bamboo, not a visual offset.
export const fluidPointToModel = (x,y,z) => [x,z,lift-y];

// Drawing only: keep water in the bore far enough from the wall that its surface cannot show through the bamboo.
// The largest drawn blob reaches about 1.45 simulation units, and 1.5 leaves a margin. Values are in tube coordinates.
const tubeDrawRadius=geometry.outer-1.5/geometry.scale;
export function fluidDrawPoint(x,y,z,angle) {
  const q=geometry.toTube(geometry.toLocal([x,y-lift,z],angle)),radius=Math.hypot(q[1],q[2]);
  if(!(radius>tubeDrawRadius&&radius<geometry.outer&&q[0]>geometry.cut*q[1]&&q[0]<18.4))return [x,y,z];
  const inward=tubeDrawRadius/radius,moved=geometry.toWorld(geometry.fromTube([q[0],q[1]*inward,q[2]*inward]),angle);
  return [moved[0],moved[1]+lift,moved[2]];
}

export function createInitialParticles(count = particleCount) {
  const data = new Float32Array(count * 20);
  // A little water in the scoop makes the first cycle visible promptly.
  const seed = geometry.initialParticles(32, -.3, true);
  let index = 0;
  for (const [x,y,z] of seed) {if(index>=count)break;data.set([x,y+lift,z],index++*20);}
  // The recycling reservoir stays below the existing pond's surface. It is
  // smaller than the old round basin, entirely inside the merged ellipse.
  for(let y=2.7;y<7.9&&index<count;y+=.68) {
    for(let x=-6.2;x<=6.2&&index<count;x+=.68) {
      for(let z=-6.2;z<=6.2&&index<count;z+=.68) {
        if(Math.hypot(x,z)>6.2)continue;
        data.set([28.43+x,y,18+z],index++*20);
      }
    }
  }
  if(index<count)throw new Error('Particle count exceeds the garden reservoir capacity');
  return data;
}

export function inspectParticleLoad(data, angle) {
  let inside=0,falling=0,pool=0,moment=0;
  for(let i=0;i<data.length;i+=20) {
    const x=data[i],y=data[i+1]-lift,z=data[i+2];
    if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(z))throw new Error('Particle water became unstable');
    const q=geometry.toTube(geometry.toLocal([x,y,z],angle));
    if(q[0]>.85*q[1]&&q[0]<17.6&&Math.hypot(q[1],q[2])<4.12){inside++;moment+=42-x;}
    else if(y>.15)falling++;else pool++;
  }
  return {inside,falling,pool,moment,total:data.length/20};
}

async function loadLocalShader(name) {
  const response=await fetch(new URL(`${name}.wgsl?v=3`,import.meta.url));
  if(!response.ok)throw new Error(`Water shader ${name} could not load (${response.status})`);
  return response.text();
}

export async function createFluidSolver({gpu=globalThis.navigator?.gpu,loadShader=loadLocalShader,onLost=()=>{}}={}) {
  if(!gpu)throw new Error('WebGPU is unavailable');
  const adapter=await gpu.requestAdapter({powerPreference:'high-performance'});
  if(!adapter)throw new Error('No WebGPU adapter is available');
  const device=await adapter.requestDevice();
  const buffers=[];
  let disposed=false;
  const lost=event=>{if(!disposed)onLost(new Error(event.error.message));};
  const dispose=()=>{
    if(disposed)return;disposed=true;
    device.removeEventListener('uncapturederror',lost);
    buffers.forEach(buffer=>buffer.destroy());device.destroy();
  };
  device.addEventListener('uncapturederror',lost);
  device.lost.then(info=>{if(!disposed)onLost(new Error(`Water GPU disconnected: ${info.message}`));});
  try {
    const names=['clearGrid','p2g_1','p2g_2','boundary','grid','advance','emitter'];
    const shaders=Object.fromEntries(await Promise.all(names.map(async name=>[name,await loadShader(name)])));
    device.pushErrorScope('validation');
    const makeBuffer=(size,usage=GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC|GPUBufferUsage.STORAGE)=>{
      const buffer=device.createBuffer({size,usage});buffers.push(buffer);return buffer;
    };
    const uniform=size=>makeBuffer(size,GPUBufferUsage.COPY_DST|GPUBufferUsage.UNIFORM);
    const particles=makeBuffer(particleCount*80);
    const readback=makeBuffer(particleCount*80,GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ);
    const bamboo=uniform(48),dimensions=uniform(16),count=uniform(4),dt=uniform(4);
    const gridCount=geometry.grid.reduce((a,b)=>a*b,1);
    const cells=makeBuffer(gridCount*16),density=makeBuffer(particleCount*4);
    device.queue.writeBuffer(dimensions,0,new Float32Array([...geometry.grid,0]));
    device.queue.writeBuffer(count,0,new Uint32Array([particleCount]));
    device.queue.writeBuffer(dt,0,new Float32Array([.12]));
    const initial=createInitialParticles();device.queue.writeBuffer(particles,0,initial);
    const stage=(label,code,resources,constants={},work=particleCount)=>{
      const module=device.createShaderModule({label,code});
      const pipeline=device.createComputePipeline({label,layout:'auto',compute:{module,constants}});
      const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:resources.map((buffer,binding)=>({binding,resource:{buffer}}))});
      return {pipeline,group,work:Math.ceil(work/64)};
    };
    const boundary=`const tubeScale=${geometry.scale.toFixed(4)};
${shaders.boundary}`;
    const emit=stage('Garden water supply',boundary+shaders.emitter,[particles,bamboo],{},64);
    const stages=[
      stage('Clear water grid',shaders.clearGrid,[cells],{},gridCount),
      stage('Particle mass transfer',shaders.p2g_1,[particles,cells,dimensions,count],{fixedPointMultiplier:1e6}),
      stage('Water pressure and viscosity',shaders.p2g_2,[particles,cells,dimensions,count,density,dt],{fixedPointMultiplier:1e6,fixedPointMultiplierInverse:1e-6,stiffness:32,restDensity:3,dynamicViscosity:.06}),
      stage('Gravity and hollow bamboo collider',boundary+shaders.grid,[cells,bamboo,dimensions],{},gridCount),
      stage('Advance fluid particles',boundary+shaders.advance,[particles,cells,bamboo,dimensions]),
    ];
    const validation=await device.popErrorScope();
    if(validation)throw new Error(validation.message);
    // Water volume scales with scale^3 and its lever arm with scale, so the tube tips at the same fill fraction.
    const mechanism=new ShishiMechanism(geometry.scale**4),emission=new geometry.EmissionBudget();
    let accumulator=0,time=0,cursor=0,lastAngle=mechanism.rest,busy=false;
    let load=inspectParticleLoad(initial,lastAngle);
    const values=new Float32Array(12);
    return {
      initial,
      async advance(delta) {
        if(disposed||busy||!(delta>0))return null;
        accumulator+=Math.min(delta,.05)*120;
        const steps=Math.min(6,Math.floor(accumulator));accumulator-=steps;
        if(!steps)return null;
        busy=true;
        try {
          const angle=mechanism.step(steps/120,load.inside,load.moment);
          const emitted=emission.take(feederFlow,steps);
          values.set([Math.cos(angle),Math.sin(angle),time,.12,cursor,emitted,feederFlow,0,Math.cos(lastAngle),Math.sin(lastAngle),(angle-lastAngle)/(.12*steps),0]);
          device.queue.writeBuffer(bamboo,0,values);
          cursor=geometry.advanceEmissionCursor(cursor,emitted,particleCount);time+=steps*.12;lastAngle=angle;
          const encoder=device.createCommandEncoder(),pass=encoder.beginComputePass();
          pass.setPipeline(emit.pipeline);pass.setBindGroup(0,emit.group);pass.dispatchWorkgroups(emit.work);
          for(let i=0;i<steps;i++)for(const stage of stages){pass.setPipeline(stage.pipeline);pass.setBindGroup(0,stage.group);pass.dispatchWorkgroups(stage.work);}
          pass.end();encoder.copyBufferToBuffer(particles,0,readback,0,readback.size);device.queue.submit([encoder.finish()]);
          await readback.mapAsync(GPUMapMode.READ);
          try {
            if(disposed)return null;
            const snapshot=new Float32Array(readback.getMappedRange()).slice();
            load=inspectParticleLoad(snapshot,angle);
            return {particles:snapshot,angle,phase:mechanism.phase,cycles:mechanism.cycles,time:time/14.4,...load};
          } finally {if(!disposed)readback.unmap();}
        } finally {busy=false;}
      },
      dispose,
    };
  } catch(error) {dispose();throw error;}
}
