import * as THREE from './vendor/three.module.js';
import {isInWaterway} from './connected-waterway.mjs?v=8';

// Values were tuned visually. The restoring term keeps a steady pour from settling into one static dent.
const WAVE_SPEED=.62,WAVE_DAMPING=.6,WAVE_RESTORE=10;
const DROP_LIMIT=.03,DROP_GAIN=.006,DROP_SPREAD=1;
const HEIGHT_LIMIT=.05,VELOCITY_LIMIT=1.2;
const WAVE_NORMAL_GAIN=4,WAVE_LIGHT_GAIN=4.5;

// A damped 2D wave simulation, driven by particles crossing the actual pond surface.
// The heights go to the GPU as a half-float texture (WebGL2 filters R16F natively), so what is drawn is the simulated wave itself.
export function createPondResponse({water,center,radius=1.6,size=67}) {
  const spacing=radius*2/(size-1), count=size*size;
  const height=new Float32Array(count), velocity=new Float32Array(count), mask=new Float32Array(count), pixels=new Uint16Array(count);
  const texture=new THREE.DataTexture(pixels,size,size,THREE.RedFormat,THREE.HalfFloatType);
  texture.minFilter=texture.magFilter=THREE.LinearFilter;texture.needsUpdate=true;
  const level=water.geometry.attributes.position.getY(0), point=new THREE.Vector3();
  let previous=null,previousTime=0,disposed=false,impacts=0,amplitude=0,awake=false;
  for(let z=0;z<size;z++)for(let x=0;x<size;x++) {
    const wx=center.x-radius+x*spacing,wz=center.z-radius+z*spacing;
    mask[z*size+x]=isInWaterway(wx,wz)?1-THREE.MathUtils.smoothstep(Math.hypot(wx-center.x,wz-center.z),radius*.7,radius):0;
  }
  function splash(x,z,speed) {
    const gx=(x-center.x+radius)/spacing,gz=(z-center.z+radius)/spacing;
    if(gx<1||gz<1||gx>size-2||gz>size-2||!isInWaterway(x,z))return;
    impacts++;awake=true;
    const strength=Math.min(DROP_LIMIT,speed*DROP_GAIN);
    const reach=Math.ceil(DROP_SPREAD*2.7);
    for(let j=Math.max(1,Math.floor(gz)-reach);j<=Math.min(size-2,Math.ceil(gz)+reach);j++) {
      for(let i=Math.max(1,Math.floor(gx)-reach);i<=Math.min(size-2,Math.ceil(gx)+reach);i++) {
        const index=j*size+i,d2=((gx-i)**2+(gz-j)**2)/(2*DROP_SPREAD**2);
        velocity[index]=Math.max(-VELOCITY_LIMIT,velocity[index]-strength*Math.exp(-d2)*mask[index]);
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
  return {
    observe,
    waves:{texture,radius,size,spacing},
    get impacts(){return impacts;},get amplitude(){return amplitude;},
    step(delta) {
      if(disposed||!awake||!Number.isFinite(delta)||delta<=0)return;
      const dt=Math.min(delta,.05),steps=Math.ceil(dt*120),h=dt/steps;
      const propagation=WAVE_SPEED**2/spacing**2,damping=Math.exp(-WAVE_DAMPING*h);
      for(let sub=0;sub<steps;sub++) {
        for(let z=1;z<size-1;z++)for(let x=1;x<size-1;x++) {
          const i=z*size+x;if(!mask[i])continue;
          const laplacian=height[i-1]+height[i+1]+height[i-size]+height[i+size]-4*height[i];
          velocity[i]=THREE.MathUtils.clamp((velocity[i]+(laplacian*propagation-WAVE_RESTORE*height[i])*h)*damping,-VELOCITY_LIMIT,VELOCITY_LIMIT);
        }
        for(let i=0;i<count;i++)height[i]=THREE.MathUtils.clamp((height[i]+velocity[i]*h)*mask[i],-HEIGHT_LIMIT,HEIGHT_LIMIT);
      }
      amplitude=0;let remaining=0;
      for(let i=0;i<count;i++) {
        const magnitude=Math.abs(height[i]);
        amplitude=Math.max(amplitude,magnitude);remaining=Math.max(remaining,magnitude,Math.abs(velocity[i])*.1);
      }
      if(remaining<1e-4){height.fill(0);velocity.fill(0);amplitude=0;awake=false;}
      for(let i=0;i<count;i++)pixels[i]=THREE.DataUtils.toHalfFloat(height[i]);
      texture.needsUpdate=true;
    },
    dispose() {
      if(disposed)return;disposed=true;texture.dispose();
    },
  };
}

// Capture the garden once (and again on day/night changes), not every frame.
// Reflections are blended into the bamboo end only; the distant pond is untouched.
export function createPondReflection({scene,water,center,waves,hidden=[]}) {
  const target=new THREE.WebGLCubeRenderTarget(128,{type:THREE.HalfFloatType});
  const camera=new THREE.CubeCamera(.05,35,target);camera.position.copy(center);camera.position.y+=.08;
  const material=water.material,oldCompile=material.onBeforeCompile,oldKey=material.customProgramCacheKey;
  let dirty=true,disposed=false,night=false;
  material.onBeforeCompile=function(shader,renderer) {
    oldCompile.call(this,shader,renderer);
    shader.uniforms.pondCenter={value:new THREE.Vector2(center.x,center.z)};
    shader.uniforms.pondReflection={value:target.texture};
    shader.uniforms.pondWaves={value:waves.texture};
    shader.uniforms.pondWaveGrid={value:new THREE.Vector3(waves.radius,1/waves.size,waves.spacing)};
    shader.vertexShader='varying vec3 vPondPosition;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvPondPosition=(modelMatrix*vec4(position,1.)).xyz;');
    shader.fragmentShader='varying vec3 vPondPosition;\nuniform vec2 pondCenter;\nuniform samplerCube pondReflection;\nuniform sampler2D pondWaves;\nuniform vec3 pondWaveGrid;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      float pondInfluence=1.-smoothstep(.48,1.15,length(vPondPosition.xz-pondCenter));`)
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.075,pondInfluence);')
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
      normal=normalize(mix(normal,nonPerturbedNormal,pondInfluence*.96));
      vec2 pondWaveUv=((vPondPosition.xz-pondCenter+pondWaveGrid.x)/pondWaveGrid.z+.5)*pondWaveGrid.y;
      float pondWaveLeft=texture2D(pondWaves,pondWaveUv-vec2(pondWaveGrid.y,0.)).r;
      float pondWaveRight=texture2D(pondWaves,pondWaveUv+vec2(pondWaveGrid.y,0.)).r;
      float pondWaveBack=texture2D(pondWaves,pondWaveUv-vec2(0.,pondWaveGrid.y)).r;
      float pondWaveFront=texture2D(pondWaves,pondWaveUv+vec2(0.,pondWaveGrid.y)).r;
      vec2 pondSlope=vec2(pondWaveLeft-pondWaveRight,pondWaveBack-pondWaveFront)/(2.*pondWaveGrid.z);
      normal=normalize(normal+(viewMatrix*vec4(pondSlope.x*${WAVE_NORMAL_GAIN.toFixed(3)},0.,pondSlope.y*${WAVE_NORMAL_GAIN.toFixed(3)},0.)).xyz);`)
      .replace('#include <opaque_fragment>',`vec3 pondDirection=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
      vec3 pondTint=diffuseColor.rgb/max(max(diffuseColor.r,diffuseColor.g),max(diffuseColor.b,.001));
      vec3 pondReflected=textureCube(pondReflection,pondDirection).rgb*pondTint;
      float pondFresnel=pow(1.-max(dot(normal,normalize(vViewPosition)),0.),4.);
      outgoingLight=mix(outgoingLight,pondReflected,pondInfluence*(.12+.35*pondFresnel));
      // Lighting only scales the existing colour, so it cannot shift hue and works at day and night.
      outgoingLight*=clamp(1.+dot(pondSlope,vec2(-.38,.38))*${WAVE_LIGHT_GAIN.toFixed(3)},.6,1.8);
      #include <opaque_fragment>`);
  };
  material.customProgramCacheKey=()=>`${oldKey.call(material)}:local-pond-reflection-v3`;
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
