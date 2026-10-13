import * as THREE from './vendor/three.module.js';
import {isInWaterway} from './connected-waterway.mjs?v=7';

// A damped height field, driven by particles crossing the actual pond surface.
// It shares the existing ellipse mesh: there is no second circular pool.
export function createPondResponse({water,center,radius=1.15}) {
  const size=49, spacing=radius*2/(size-1), count=size*size;
  const height=new Float32Array(count), velocity=new Float32Array(count), mask=new Float32Array(count);
  const positions=water.geometry.attributes.position, rest=positions.array.slice();
  const level=positions.getY(0), point=new THREE.Vector3();
  let previous=null,previousTime=0,disposed=false,impacts=0,amplitude=0,awake=false;
  for(let z=0;z<size;z++)for(let x=0;x<size;x++) {
    const wx=center.x-radius+x*spacing,wz=center.z-radius+z*spacing;
    mask[z*size+x]=isInWaterway(wx,wz)?1-THREE.MathUtils.smoothstep(Math.hypot(wx-center.x,wz-center.z),radius*.65,radius):0;
  }
  const affected=[];
  for(let i=0;i<positions.count;i++) {
    const x=positions.getX(i),z=positions.getZ(i);
    if(Math.hypot(x-center.x,z-center.z)<radius&&isInWaterway(x,z))affected.push(i);
  }
  function splash(x,z,speed) {
    const gx=(x-center.x+radius)/spacing,gz=(z-center.z+radius)/spacing;
    if(gx<1||gz<1||gx>size-2||gz>size-2||!isInWaterway(x,z))return;
    if(Math.hypot(x-center.x,z-center.z)>radius*.9)return;
    impacts++;awake=true;
    // A falling drop depresses the surface; the wave equation spreads it out.
    for(let j=Math.max(1,Math.floor(gz)-3);j<=Math.min(size-2,Math.ceil(gz)+3);j++) {
      for(let i=Math.max(1,Math.floor(gx)-3);i<=Math.min(size-2,Math.ceil(gx)+3);i++) {
        const index=j*size+i,d2=((gx-i)**2+(gz-j)**2)/2;
        velocity[index]=Math.max(-.6,velocity[index]-Math.min(.2,speed*.07)*Math.exp(-d2)*mask[index]);
      }
    }
  }
  function observe(particles,matrix,time) {
    const first=!previous||previous.length!==particles.length/20*3;
    if(first)previous=new Float32Array(particles.length/20*3);
    const dt=time-previousTime;
    for(let i=0,j=0;i<particles.length;i+=20,j+=3) {
      point.set(particles[i],particles[i+1],particles[i+2]).applyMatrix4(matrix);
      const oldY=previous[j+1];
      if(!first&&dt>0&&oldY>level&&point.y<=level) {
        const fraction=(oldY-level)/(oldY-point.y);
        splash(THREE.MathUtils.lerp(previous[j],point.x,fraction),THREE.MathUtils.lerp(previous[j+2],point.z,fraction),(oldY-point.y)/dt);
      }
      previous[j]=point.x;previous[j+1]=point.y;previous[j+2]=point.z;
    }
    previousTime=time;
  }
  function sample(x,z) {
    const gx=(x-center.x+radius)/spacing,gz=(z-center.z+radius)/spacing;
    if(gx<0||gz<0||gx>=size-1||gz>=size-1)return 0;
    const ix=Math.floor(gx),iz=Math.floor(gz),a=iz*size+ix,fx=gx-ix,fz=gz-iz;
    return THREE.MathUtils.lerp(THREE.MathUtils.lerp(height[a],height[a+1],fx),THREE.MathUtils.lerp(height[a+size],height[a+size+1],fx),fz);
  }
  return {
    observe,
    get impacts(){return impacts;},get amplitude(){return amplitude;},
    step(delta) {
      if(disposed||!awake||!Number.isFinite(delta)||delta<=0)return;
      const dt=Math.min(delta,.05),steps=Math.ceil(dt*120),h=dt/steps;
      const propagation=.75**2/spacing**2,damping=Math.exp(-2.2*h);
      for(let sub=0;sub<steps;sub++) {
        for(let z=1;z<size-1;z++)for(let x=1;x<size-1;x++) {
          const i=z*size+x;if(!mask[i])continue;
          const laplacian=height[i-1]+height[i+1]+height[i-size]+height[i+size]-4*height[i];
          velocity[i]=THREE.MathUtils.clamp((velocity[i]+laplacian*propagation*h)*damping,-.6,.6);
        }
        for(let i=0;i<count;i++)height[i]=THREE.MathUtils.clamp((height[i]+velocity[i]*h)*mask[i],-.035,.035);
      }
      // Once displacement and momentum are negligible, stop CPU work and uploads.
      let remaining=0;
      for(let i=0;i<count;i++)remaining=Math.max(remaining,Math.abs(height[i]),Math.abs(velocity[i])*.1);
      if(remaining<1e-5){height.fill(0);velocity.fill(0);awake=false;}
      amplitude=0;
      for(const i of affected) {
        const wave=sample(rest[i*3],rest[i*3+2]);amplitude=Math.max(amplitude,Math.abs(wave));
        positions.setY(i,rest[i*3+1]+wave);
      }
      positions.needsUpdate=true;water.geometry.computeVertexNormals();
    },
    dispose() {
      if(disposed)return;disposed=true;
      positions.array.set(rest);positions.needsUpdate=true;water.geometry.computeVertexNormals();
    },
  };
}

// Capture the garden once (and again on day/night changes), not every frame.
// Reflections are blended into the bamboo end only; the distant pond is untouched.
export function createPondReflection({scene,water,center,hidden=[]}) {
  const target=new THREE.WebGLCubeRenderTarget(128,{type:THREE.HalfFloatType});
  const camera=new THREE.CubeCamera(.05,35,target);camera.position.copy(center);camera.position.y+=.08;
  const material=water.material,oldCompile=material.onBeforeCompile,oldKey=material.customProgramCacheKey;
  let dirty=true,disposed=false,night=false;
  material.onBeforeCompile=function(shader,renderer) {
    oldCompile.call(this,shader,renderer);
    shader.uniforms.pondCenter={value:new THREE.Vector2(center.x,center.z)};
    shader.uniforms.pondReflection={value:target.texture};
    shader.vertexShader='varying vec3 vPondPosition;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvPondPosition=(modelMatrix*vec4(position,1.)).xyz;');
    shader.fragmentShader='varying vec3 vPondPosition;\nuniform vec2 pondCenter;\nuniform samplerCube pondReflection;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      float pondInfluence=1.-smoothstep(.48,1.15,length(vPondPosition.xz-pondCenter));`)
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.075,pondInfluence);')
      .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\nnormal=normalize(mix(normal,nonPerturbedNormal,pondInfluence*.96));')
      .replace('#include <opaque_fragment>',`vec3 pondDirection=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
      vec3 pondTint=diffuseColor.rgb/max(max(diffuseColor.r,diffuseColor.g),max(diffuseColor.b,.001));
      vec3 pondReflected=textureCube(pondReflection,pondDirection).rgb*pondTint;
      float pondFresnel=pow(1.-max(dot(normal,normalize(vViewPosition)),0.),4.);
      outgoingLight=mix(outgoingLight,pondReflected,pondInfluence*(.12+.35*pondFresnel));
      #include <opaque_fragment>`);
  };
  material.customProgramCacheKey=()=>`${oldKey.call(material)}:local-pond-reflection-v2`;
  material.needsUpdate=true;
  return {
    texture:target.texture,
    setTimeOfDay(value){night=value==='night';dirty=true;},
    capture(renderer) {
      if(!dirty||disposed)return;
      const background=scene.background,objects=[water,...hidden],visible=objects.map(o=>o.visible);
      const shadowUpdate=renderer.shadowMap.autoUpdate,shadowDirty=renderer.shadowMap.needsUpdate;
      const renderTarget=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel(),xr=renderer.xr.enabled;
      try {
        objects.forEach(o=>{o.visible=false;});scene.background=new THREE.Color(night?0x172b38:0xcbd9c5);
        renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=false;
        camera.update(renderer,scene);dirty=false;
      } finally {
        objects.forEach((o,i)=>{o.visible=visible[i];});scene.background=background;
        renderer.shadowMap.autoUpdate=shadowUpdate;renderer.shadowMap.needsUpdate=shadowDirty;
        renderer.setRenderTarget(renderTarget,face,mip);renderer.xr.enabled=xr;
      }
    },
    dispose() {
      if(disposed)return;disposed=true;target.dispose();
      material.onBeforeCompile=oldCompile;material.customProgramCacheKey=oldKey;material.needsUpdate=true;
    },
  };
}
