import * as THREE from './vendor/three.module.js';
import {MarchingCubes} from './vendor/addons/objects/MarchingCubes.js';
import {createFluidSolver,fluidDrawPoint,inspectParticleLoad} from './fluid/solver.mjs?v=3';
import {createPondResponse,createPondReflection} from './pond-response.mjs?v=6';

export async function createParticleWater({scene,bambooRoot,waterHeight,pondWater,onError=()=>{},onFrame=()=>{},createSolver=createFluidSolver}) {
  let disposed=false,busy=false,pending=null,accumulator=0;
  let solver,material,surface,group,current,pool,reflection,initialized=false,initializationError=null;
  function dispose() {
    if(disposed)return;disposed=true;pending=null;
    solver?.dispose();pool?.dispose();reflection?.dispose();group?.removeFromParent();surface?.geometry.dispose();material?.dispose();
  }
  const fail=error=>{
    if(disposed)return;
    if(!initialized){initializationError=error;return;}
    dispose();onError(error);
  };
  try {
  solver=await createSolver({onLost:fail});
  if(initializationError)throw initializationError;
  material=new THREE.MeshPhysicalMaterial({color:0x82b7ae,roughness:.13,metalness:.12,clearcoat:1,clearcoatRoughness:.08});
  surface=new MarchingCubes(72,material,false,false,30000);
  surface.name='ShishiParticleWater';surface.isolation=60;
  surface.position.set(30,31,18);surface.scale.setScalar(28);
  surface.frustumCulled=false;surface.receiveShadow=true;
  group=new THREE.Group();group.name='LiveParticleFountain';group.matrixAutoUpdate=false;
  // Simulation XYZ -> the Blender model's XZY axes, undoing grid padding.
  const conversion=new THREE.Matrix4().makeRotationX(-Math.PI/2);conversion.elements[14]=8;
  bambooRoot.updateWorldMatrix(true,false);
  group.matrix.copy(bambooRoot.matrixWorld).multiply(conversion);
  group.add(surface);scene.add(group);
  if(pondWater) {
    const center=new THREE.Vector3(28.43,8,18).applyMatrix4(group.matrix);center.y=waterHeight;
    pool=createPondResponse({water:pondWater,center});
    reflection=createPondReflection({scene,water:pondWater,center,waves:pool.waves,hidden:[group]});
    material.envMap=reflection.texture;material.envMapIntensity=.8;
    material.color.copy(pondWater.material.color);material.metalness=0;material.roughness=.08;
    material.transparent=true;material.opacity=pondWater.material.opacity;material.depthWrite=false;
  }
  const point=new THREE.Vector3();
  current={particles:solver.initial,angle:-.3,phase:'Filling',cycles:0,time:0,...inspectParticleLoad(solver.initial,-.3)};
  function display(frame) {
    pool?.observe(frame.particles,group.matrix,frame.time);
    surface.reset();let visible=0;
    for(let i=0;i<frame.particles.length;i+=20) {
      const x=frame.particles[i],y=frame.particles[i+1],z=frame.particles[i+2];
      point.set(x,y,z).applyMatrix4(group.matrix);
      if(point.y<waterHeight-.025)continue; // Reservoir is below the shared pond.
      const [drawX,drawY,drawZ]=fluidDrawPoint(x,y,z,frame.angle);
      surface.addBall((drawX-2)/56,(drawY-3)/56,(drawZ+10)/56,.008,12);
      visible++;
    }
    surface.update();current=frame;
    onFrame({phase:frame.phase,cycles:frame.cycles,inside:frame.inside,falling:frame.falling,total:frame.total,visible,angle:frame.angle,time:frame.time,poolImpacts:pool?.impacts??0,poolAmplitude:pool?.amplitude??0});
  }
  display(current);
  initialized=true;
  return {
    get angle(){return current.angle;},
    step(delta) {
      if(disposed||!(delta>0))return;
      // Retain short readback delays; cap long stalls to avoid a catch-up spiral.
      accumulator=Math.min(.25,accumulator+delta);
      // Keep each GPU batch bounded without throwing away the remaining time.
      if(busy||pending||accumulator<1/30)return;
      const dt=Math.min(.05,accumulator);accumulator-=dt;busy=true;
      solver.advance(dt).then(frame=>{if(!disposed)pending=frame;}).catch(fail).finally(()=>{busy=false;});
    },
    present(active,delta=0) {
      // A late readback must not move water or bamboo after Pause was pressed.
      if(disposed||!active)return;
      if(pending){const frame=pending;pending=null;display(frame);}
      pool?.step(delta);
    },
    renderReflection(renderer){if(!disposed)try{reflection?.capture(renderer);}catch(error){fail(error);}},
    setTimeOfDay(value){reflection?.setTimeOfDay(value);},
    dispose,
  };
  } catch(error) {dispose();throw error;}
}
