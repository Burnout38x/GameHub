import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PLATEAU_Y } from '@/lib/fortress/content';
import { launcherPosition, type WorldState } from '@/lib/fortress/world';
import type { FramePose, ShotEvent } from '@/lib/fortress/physics';
import { lagoonPosition, type Throw, type Course } from '@/lib/lagoon/engine';
import { animateAnimal, bird, pig } from './animals';
import { coast } from './coast';

export interface LagoonFrame {
  course: Course;
  fort: boolean;
  paused: boolean;
  world: WorldState;
  aim: Throw;
  flying: boolean;
  loaded: boolean;
  inspect: boolean;
  orbit: number;
  tilt: number;
  drawing: boolean;
  gripping: boolean;
  abilityFrame?: number;
  wind: number;
  frame: number;
  fps: number;
  ball?: FramePose;
  poses?: Map<number, FramePose>;
  trail: FramePose[];
  removed: Set<number>;
  events: ShotEvent[];
}

const origin = launcherPosition(0);
const up = new T.Vector3(0, 1, 0);
const ease = (t: number) => { const x = T.MathUtils.clamp(t, 0, 1); return x * x * (3 - 2 * x); };

type Finish = 'wood' | 'glass' | 'stone' | 'steel' | 'pier' | 'bark';
const V = (x:number,y:number,z:number) => new T.Vector3(x,y,z);

// Paint the grain, rope bands, rivets and glints once per material. A whole
// support, including its bevel, costs one draw even in the close-up view.
function paintedFinish(kind: Finish) {
  const canvas = document.createElement('canvas');
  canvas.width=512;
  canvas.height=128;
  const g=canvas.getContext('2d')!;
  const timber=kind==='wood'||kind==='pier'||kind==='bark';
  const glass=kind==='glass';
  const face=g.createLinearGradient(0,0,0,128);
  const colors=glass ? ['#e8ffff','#43f6ff','#2faccf','#2c76a9','#153b74'] :
    timber ? ['#ffdf93','#ffad52','#eb8233','#b6501f','#8b3217'] :
    ['#cde4ff','#91aac9','#617696','#3d4a6a','#242c48'];
  colors.forEach((c,i)=>face.addColorStop([0,.12,.49,.89,1][i],c));
  g.fillStyle=face;
  g.fillRect(0,0,512,128);
  const line=(ink:string,x:number,y:number,w:number,h:number)=>{
    g.fillStyle=ink;g.fillRect(x,y,w,h);
  };
  if(timber){
    for(let i=0;i<27;i++){
      g.strokeStyle=i%3?'#52201346':'#ffeeb660';
      g.lineWidth=1+i%4;
      const x=(i*149)%500-48;
      g.beginPath();
      g.moveTo(x,i*5);
      g.bezierCurveTo(x+88,i*5+13*Math.sin(i),x+134,i*5-8,x+243,i*5+4);
      g.stroke();
    }
    for(const [x,y] of [[146,84],[368,41]])for(let i=1;i<=3;i++){
      g.beginPath();
      g.ellipse(x,y,9*i,3*i,-.09,0,2*Math.PI);
      g.strokeStyle=i===1?'#602922ab':'#8c310d55';
      g.stroke();
    }
  } else if(glass){
    g.save();g.transform(1,0,-.54,1,0,0);
    for(const x of [96,205,402]) {
      line('#e4ffff96',x,0,36,128);
      line('#f3ffffdb',x+44,0,11,128);
    }
    g.restore();
  } else {
    for(let i=0;i<320;i++){
      const w=1+i%8;
      line(i%2?'#2534554a':'#f5f5ffa6',(i*331)%510,(i*43)%126,w,w*.55);
    }
    for(const x of [164,333]){
      line('#253251',x,0,7,128);
      line('#cfddff',x+7,0,3,128);
    }
  }
  line(glass?'#e2ffff':'#fff6bcaa',0,6,512,5);
  line(glass?'#63edff':'#180a245e',0,114,512,8);
  if(kind==='wood'||kind==='glass'||kind==='stone'||kind==='steel') {
    for(const edge of [0,1]){
      const x=edge?446:14;
      line('#182440aa',x-4,0,57,128);
      line(glass?'#177697':'#44304a',x,0,47,128);
      line(glass?'#87fcff':'#ffd55d',x+3,0,6,128);
      line(glass?'#87fcff':'#ffbe40',x+37,0,7,128);
      for(const y of [35,94]){
        for(const [r,ink,dy] of [[11,'#1a1836',2],[8,'#ed9336',0],[5,'#ffed9b',-3]] as const){
          g.fillStyle=ink;
          g.beginPath();g.arc(x+23,y+dy,r,0,2*Math.PI);g.fill();
        }
      }
    }
  }
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  texture.anisotropy=4;
  return new T.MeshPhongMaterial({map:texture,shininess:glass?48:12,specular:glass?0xd7ffff:0x342317});
}

function softShadow() {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=96;
  const g=canvas.getContext('2d')!;
  const shade=g.createRadialGradient(48,48,0,48,48,48);
  shade.addColorStop(0,'#210f35ec');
  shade.addColorStop(.45,'#331334ae');
  shade.addColorStop(.8,'#30103844');
  shade.addColorStop(1,'#35134400');
  g.fillStyle=shade;g.fillRect(0,0,96,96);
  return new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas),transparent:true,depthWrite:false});
}

const wakes = { stone: 0x09e0ff, iron: 0xc164ff, bomb: 0xff9625 };

// An ink edge keeps the markers legible against both the sun and the sea.
function aimGuide(scene:T.Scene, disk:T.PlaneGeometry) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=64;
  const g=canvas.getContext('2d')!;
  for(const [r,ink] of [[31,'#242041c7'],[23,'#ffe19b'],[19,'#ffffed']] as const) {
    g.fillStyle=ink;
    g.beginPath();
    g.arc(32,32,r,0,Math.PI*2);
    g.fill();
  }
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  const markers=new T.InstancedMesh(disk,new T.MeshBasicMaterial({map,transparent:true,depthWrite:false}),18);
  markers.frustumCulled=false;
  scene.add(markers);
  const matrix=new T.Matrix4();
  let lastAim: Throw | undefined, lastWind: number | undefined;
  return (state:LagoonFrame)=>{
    markers.visible=state.loaded&&state.drawing&&!state.inspect;
    if(!markers.visible)return;
    const {aim,wind}=state;
    if(lastWind===wind && lastAim && lastAim.ammo===aim.ammo &&
      lastAim.power===aim.power && lastAim.angle===aim.angle && lastAim.abilityFrame===aim.abilityFrame)return;
    lastAim={...aim};
    lastWind=wind;
    markers.count=0;
    for(let i=0;i<18;i++) {
      const {x,y}=lagoonPosition(state.aim,state.wind,(i+1)*.09);
      if(y<=PLATEAU_Y+.2)break;
      const r=.343-i*.009;
      matrix.makeScale(r,r,1).setPosition(x,y,0);
      markers.setMatrixAt(i,matrix);
      markers.count++;
    }
    markers.instanceMatrix.needsUpdate=true;
  };
}

// One strip follows the actual replay, so a dive bends the stream at the
// point of activation. The outer edges fade into the air around the core.
function flightRibbon(scene:T.Scene) {
  const shape=new T.BufferGeometry();
  const points=new T.BufferAttribute(new Float32Array(11*3*3),3).setUsage(T.DynamicDrawUsage);
  const colors=new T.BufferAttribute(new Float32Array(11*3*4),4).setUsage(T.DynamicDrawUsage);
  shape.setAttribute('position',points);
  shape.setAttribute('color',colors);
  const indices:number[]=[];
  for(let i=0;i<30;i+=3)indices.push(i,i+3,i+1,i+1,i+3,i+4,i+1,i+4,i+2,i+2,i+4,i+5);
  shape.setIndex(indices);
  const paint=new T.MeshBasicMaterial({vertexColors:true,transparent:true,side:T.DoubleSide,depthWrite:false});
  paint.forceSinglePass=true;
  const ribbon=new T.Mesh(shape,paint);
  ribbon.frustumCulled=false;
  scene.add(ribbon);
  const ink=new T.Color();
  return ({trail,ball,aim}:LagoonFrame,empowered:boolean)=>{
    const length=Math.min(10,trail.length);
    ribbon.visible=!!ball&&length>0;
    if(!ribbon.visible||!ball)return;
    shape.setDrawRange(0,length*12);
    ink.setHex(wakes[aim.ammo]);
    const head=trail[0];
    const strength=Math.min(1,Math.hypot(ball[1]-head[1],ball[2]-head[2])/53);
    for(let i=0;i<=length;i++){
      const here=i ? trail[i-1] : ball;
      const before=i>1 ? trail[i-2] : ball;
      const after=i<length ? trail[i] : here;
      const dx=before[1]-after[1],dy=before[2]-after[2];
      const fade=Math.sqrt(1-i/10);
      const w=(empowered ? .98 : .61)*fade*strength/Math.max(Math.hypot(dx,dy),1);
      for(const side of [-1,0,1]){
        const p=i*3+side+1;
        points.setXYZ(p,here[1]/100-dy*w*side,here[2]/100+dx*w*side,-.22);
        if(side)colors.setXYZW(p,ink.r,ink.g,ink.b,.38*fade);
        else colors.setXYZW(p,1,1,.95,.98*fade);
      }
    }
    points.needsUpdate=true;
    colors.needsUpdate=true;
  };
}

// The collision solver supplies the X/Y poses. Depth, lighting, scenery and
// the tracking camera are presentation only, so both devices replay the same shot.
export function openArena(canvas: HTMLCanvasElement, latest: () => LagoonFrame, onPaint: () => void) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(25, 2, .5, 450);
  // One narrow light frustum covers just the playable strip. The static
  // harbour never enters the shadow pass and aiming reuses the same map.
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const light = new T.DirectionalLight('#fff0ce', 2.62);
  light.target.position.set(56,9,0);
  light.position.set(41,47,29);
  light.castShadow = true;
  light.shadow.mapSize.set(1024,512);
  Object.assign(light.shadow.camera,{left:-33,right:33,top:17,bottom:-17,near:10,far:95});
  light.shadow.camera.updateProjectionMatrix();
  light.shadow.bias=-.00021;
  light.shadow.normalBias=.036;
  const ambient = new T.HemisphereLight('#fffbec', '#c5949c', 1.48);
  scene.add(ambient,light,light.target);
  const rim = new T.DirectionalLight('#ffe1a2', 1.15);
  rim.position.set(7, 5, -10);
  scene.add(rim);
  const updateWater = coast(scene);
  let lit: Course | undefined;
  function lighting(course: Course) {
    if(lit===course)return;
    lit=course;
    const dusk=course==='arches', night=course==='spire';
    light.color.setHex(dusk ? 0xffd095 : night ? 0xdfefff : 0xffefc8);
    ambient.color.setHex(night ? 0xbacaff : dusk ? 0xffe9ef : 0xfffbec);
    ambient.groundColor.setHex(night ? 0x795a9e : dusk ? 0xd7796e : 0xc5949c);
    rim.color.setHex(night ? 0x86f6ff : dusk ? 0xffac47 : 0xffefbe);
    rim.intensity=night ? 2.3 : dusk ? 2.05 : 1.42;
  }
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const colors = new Map<string, T.MeshLambertMaterial>();
  function material(color: string) {
    if (!colors.has(color)) colors.set(color, new T.MeshLambertMaterial({ color }));
    return colors.get(color)!;
  }
  const cube = new T.BoxGeometry(1, 1, 1);
  const tube = new T.CylinderGeometry(1, 1, 1, 12);
  const globe = new T.SphereGeometry(1, 12, 8);
  function solid(parent: T.Object3D, geometry: T.BufferGeometry, color: string | T.Material, x = 0, y = 0, z = 0) {
    const mesh = new T.Mesh(geometry, typeof color === 'string' ? material(color) : color);
    mesh.position.set(x,y,z);
    parent.add(mesh);
    return mesh;
  }
  function box(parent: T.Object3D, color: string, w: number, h: number, d: number, x: number, y: number, z: number) {
    const mesh = solid(parent, cube, color,x,y,z);
    mesh.scale.set(w,h,d);
    return mesh;
  }
  function connect(mesh: T.Mesh, a: T.Vector3, b: T.Vector3, r: number) {
    const dir = b.clone().sub(a);
    mesh.position.copy(a).lerp(b, .5);
    mesh.scale.set(r, dir.length(), r);
    mesh.quaternion.setFromUnitVectors(up, dir.normalize());
  }
  const unitShadow = softShadow();
  const disk = new T.PlaneGeometry(2,2);
  const floor = PLATEAU_Y;
  function shadow(size:number,x=0,y=floor+.025,z=0) {
    const m = solid(scene, disk, unitShadow, x,y,z);
    m.rotation.x = -Math.PI/2;
    m.scale.set(size,size*.65,1);
    return m;
  }
  const finishes=new Map<Finish,T.MeshPhongMaterial>();
  function finish(kind:Finish){
    if(!finishes.has(kind))finishes.set(kind,paintedFinish(kind));
    return finishes.get(kind)!;
  }

  // Batch all stationary harbour trim by shape, including coiled mooring
  // lines and lifebuoys. Instancing keeps the whole jetty under ten draws.
  const pier=new T.Group();
  const rivet=new T.OctahedronGeometry();
  const piling=new T.CylinderGeometry(1,1,1,8);
  const jetty=new T.InstancedMesh(new RoundedBoxGeometry(1.98,.54,5.2,1,.07),finish('pier'),37);
  jetty.receiveShadow=true;
  const transform=new T.Matrix4();
  for(let i=0;i<37;i++) {
    jetty.setMatrixAt(i,transform.makeTranslation(20+i*2,floor-.27,0));
    jetty.setColorAt(i,new T.Color([0xffd7be,0xffefdf,0xeac8a0,0xfff8d8][i%4]));
  }
  scene.add(jetty);
  box(pier,'#522437',74,.9,4.75,56,floor-.97,0);
  box(pier,'#e37630',74,.2,.22,56,floor-.78,2.33);
  box(pier,'#a45124',74,.2,.19,56,floor-1.27,2.36);
  const ring=new T.TorusGeometry(.72,.184,8,28);
  const strip=new T.TorusGeometry(.72,.194,8,5,.52);
  for(let i=0;i<19;i++){
    const x=20+i*4;
    solid(pier,piling,'#613133',x,floor-2.4,2.36).scale.set(.4,4.1,.4);
    for(const dy of [.62,.81,1.01])solid(pier,piling,'#ebb36a',x,floor-dy,2.36).scale.set(.455,.121,.455);
    for(const side of [-1,1])solid(pier,rivet,'#663320',x+side*.42,floor-.262,2.581).scale.setScalar(.081);
    if(i%4===2) {
      solid(pier,ring,'#e9342b',x,floor-.905,2.92);
      for(let j=0;j<4;j++)solid(pier,strip,'#fffcdf',x,floor-.905,2.935).rotation.z=j*Math.PI/2-.26;
    }
    if(i%2===0&&i<18){
      let prior=V(x,floor-.7,2.59);
      for(let step=1;step<=10;step++){
        const f=step/10, next=V(x+f*8,floor-.7-1.25*Math.sin(f*Math.PI),2.59);
        connect(solid(pier,piling,'#ce8947'),prior,next,.085);prior=next;
      }
    }
  }
  for (const shape of [cube,piling,rivet,ring,strip]) {
    const parts=pier.children.filter((m):m is T.Mesh<T.BufferGeometry,T.MeshLambertMaterial> => m instanceof T.Mesh && m.geometry===shape);
    const batch=new T.InstancedMesh(shape,material('#ffffff'),parts.length);
    parts.forEach((m,i)=>{m.updateMatrix();batch.setMatrixAt(i,m.matrix);batch.setColorAt(i,m.material.color);});
    scene.add(batch);
  }
  pier.clear();

  // A braced yoke with leather bindings, two sprung forks and a deep pocket.
  shadow(3.2,36);
  const root=V(36,5.18,0);
  // The wide gate keeps the near rail clear of the bill. Its midpoint is
  // the launch origin used by the solver and the dotted guide.
  const tips=[V(origin.x-2.47,origin.y-.16,-2.98),V(origin.x+2.47,origin.y-.16,2.98)];
  const shaft=new T.CylinderGeometry(.71,.88,1.44,16);
  solid(scene,shaft,finish('bark'),36,4.77,0).castShadow=true;
  const collar=new T.TorusGeometry(.87,.113,6,20);
  for(const y of [4.37,4.58,4.78,5.0])solid(scene,collar,'#ffd174',36,y,0).rotation.x=Math.PI/2;
  solid(scene,tube,'#2d2344',36,4.23,0).scale.set(1.28,.46,1.28);
  solid(scene,tube,'#f1a233',36,4.35,0).scale.set(1.3,.128,1.3);
  solid(scene,globe,'#ad4822',root.x,root.y,0).scale.set(.83,.81,.79);
  const medal=solid(scene,tube,'#27274a',36,5.21,1.12);
  medal.rotation.x=Math.PI/2;medal.scale.set(.66,.18,.66);
  solid(scene,ring,'#ffb536',36,5.21,1.22).scale.setScalar(.79);
  solid(scene,new T.OctahedronGeometry(.44),'#11efcb',36,5.21,1.22).scale.x=.75;
  const elastic=new T.CylinderGeometry(1,1,1,8);
  const forks=tips.map((tip,i)=>{
    const branch=new T.Group();
    branch.position.copy(root);
    scene.add(branch);
    const end=tip.clone().sub(root), vec=V(0,0,0);
    const arm=solid(branch,new T.CylinderGeometry(.98,1.24,1,14),finish('bark'));
    arm.castShadow=true;
    const elbow=V(end.x*.69,.88,end.z*.86);
    const brace=solid(branch,new T.CylinderGeometry(.98,1.24,1,14),finish('bark'));
    brace.castShadow=true;
    connect(brace,vec,elbow,.652);
    solid(branch,globe,'#ae4b22',elbow.x,elbow.y,elbow.z).scale.setScalar(.68);
    connect(arm,elbow,end,.578);
    solid(branch,globe,'#ad4920',end.x,end.y,end.z).scale.set(.57,.5,.57);
    for (let j=0;j<5;j++) {
      const t=.588+j*.065;
      connect(solid(branch,tube,j===1||j===3?'#6c2822':'#ffbc47'),elbow.clone().lerp(end,t),elbow.clone().lerp(end,t+.068),.642);
    }
    connect(solid(branch,tube,'#3f1b31'),elbow.clone().lerp(end,.869),elbow.clone().lerp(end,1.023),.647);
    const knob=solid(branch,globe,'#ffbd45',end.x,end.y,end.z+.6);
    knob.scale.set(.258,.26,.14);
    return {branch, end, band:solid(scene,elastic,i?'#692236':'#35162b')};
  });
  // Open saddle under the bird. Its two brass eyelets are also the actual
  // attachment points for the elastics, even as the pocket rotates.
  const pouch=new T.Group();
  scene.add(pouch);
  const saddle = new T.CylinderGeometry(1,1,1.18,20,1,true,.1,Math.PI-.2);
  saddle.rotateZ(-Math.PI/2).scale(1,1.26,1.74).translate(-.18,-.48,0);
  const leather=material('#612037');
  leather.side=T.DoubleSide;
  solid(pouch,saddle,leather).castShadow=true;
  const lip=new T.TorusGeometry(1,.058,6,22,Math.PI-.2);
  lip.rotateZ(.1).rotateX(Math.PI).rotateY(-Math.PI/2).scale(1,1.26,1.74);
  for(const x of [-.77,.41])solid(pouch,lip,'#f49944',x,-.48,0);
  const anchors = [-1,1].map(side=>{
    const z=side*1.72;
    solid(pouch,globe,'#612037',-.18,-.63,z).scale.set(.59,.42,.15);
    solid(pouch,globe,'#ffb639',-.18,-.63,z+side*.16).scale.set(.262,.262,.107);
    return V(-.18,-.63,z);
  });
  const birdShadow=shadow(2.14);
  const towerShadow=shadow(11.5,76,floor+.023,-.16);
  towerShadow.scale.y=2.18;
  const birds = { stone:bird('stone'), iron:bird('iron'), bomb:bird('bomb') };
  scene.add(...Object.values(birds));
  const targets = [pig('sailor'),pig('lookout'),pig('sailor'),pig('lookout'),pig('sailor'),pig('captain')];
  const aimDots = aimGuide(scene,disk);
  const wake = flightRibbon(scene);
  const mast = new T.Group();
  mast.position.set(28.74,floor,-2.48);
  scene.add(mast);
  const pole = solid(mast,tube,'#714235',0,5.51);
  pole.scale.set(.11,11.02,.11);
  solid(mast,globe,'#ffc750',0,11.05).scale.setScalar(.22);
  const flag = new T.Group();
  flag.position.y = 10.17;
  mast.add(flag);
  for(let i=0;i<5;i++){
    const stripe = solid(flag,new T.CylinderGeometry(.58-i*.08,.66-i*.08,.62,10),i%2?'#fff6d5':'#e54e27',.4+.6*i,-.04*i,0);
    stripe.rotation.z = -Math.PI/2;
  }

  // Cache reusable blocks by dimensions. A change of seat or an automatic
  // rebuild can bring the same body ID back on a different course.
  const templates = new Map<string,T.Group>();
  const pieces = new Map<number,T.Group>();
  const palette = {
    wood: ['#ce7132','#773e21','#ffca70'],
    stone: ['#668096','#364758','#adcad9'],
    glass:['#56d8ec','#216da2','#d5ffff'],
    steel:['#61737e','#323d4f','#93b9cd'],
  };
  function block(kind:keyof typeof palette, w:number, h:number) {
    const key = kind + '/' + w + '/' + h;
    let original = templates.get(key);
    if (!original) {
      original = new T.Group();
      const details = new T.Group();
      details.rotation.z = h>w ? Math.PI/2 : 0;
      original.add(details);
      const span=Math.max(w,h), width=Math.min(w,h);
      // Paired legs and recessed crossbars form a trestle. Keep the four
      // faces in one draw and on the same rigid body as their XY collider.
      const depth = 2.86;
      let geometry: T.BufferGeometry;
      if (h > w) {
        const parts = [-1,1].flatMap(side => [
          new RoundedBoxGeometry(span,width,.79,1,.076).translate(0,0,side*(depth-.79)/2),
          new RoundedBoxGeometry(.33,width*.83,depth-1.44,1,.052).translate(side*span*.39,0,0),
        ]);
        geometry = mergeGeometries(parts);
        for(const part of parts) part.dispose();
      } else geometry = new RoundedBoxGeometry(span,width,depth,1,.094);
      const beam = solid(details,geometry,finish(kind));
      beam.castShadow=true;
      beam.receiveShadow=true;
      const crack = new T.Group();
      crack.name = 'crack';
      details.add(crack);
      const split = [-.4,-.15,-.25,.17,.02,.38];
      for (let i=0;i<split.length-1;i++) {
        const a=new T.Vector3(split[i]*width,(.5-i*.2)*width,depth/2+.03);
        const b=new T.Vector3(split[i+1]*width,(.3-i*.2)*width,depth/2+.03);
        connect(solid(crack,tube,palette[kind][1]),a,b,.048);
      }
      templates.set(key,original);
    }
    return original.clone();
  }
  const cracks = new Map<number,T.Object3D>();
  const footing = Array.from({length:targets.length},()=>shadow(1.8));
  const skillPaint=new T.MeshBasicMaterial({transparent:true,depthWrite:false});
  const skillRing = solid(scene,new T.RingGeometry(.92,1,36),skillPaint);
  const flare = new T.PointLight(0xffa32a,0,13,2);
  scene.add(flare);
  let lastWorld: WorldState | undefined;
  let assigned=new Map<number,T.Group>();
  function rebuild(world:WorldState) {
    pieces.forEach(m=>scene.remove(m));
    pieces.clear();
    cracks.clear();
    targets.forEach(m=>{m.visible=false;});
    const crew=world.bodies.filter(b=>b.kind==='royal').sort((a,b)=>a.y-b.y||a.x-b.x);
    // Surviving crew keep their original uniforms after a collapse.
    if(world.bodies.every(b=>b.hp===b.maxHp) || crew.some(body=>!assigned.has(body.id))) {
      assigned=new Map(crew.map((body,i)=>[body.id,i===crew.length-1 ? targets[targets.length-1] : targets[i]]));
    }
    for(const body of world.bodies) {
      const piece = body.kind==='royal' ? assigned.get(body.id) : block(body.material,body.w,body.h);
      if (!piece) continue;
      scene.add(piece);
      pieces.set(body.id,piece);
      const crack = piece.getObjectByName('crack');
      if (crack) cracks.set(body.id,crack);
    }
    lastWorld=world;
  }

  // Shared pools bound the GPU cost even when a whole bridge goes at once.
  const starPath=new T.Shape();
  for(let i=0;i<10;i++) {
    const angle=Math.PI*i/5, r=i%2 ? .49 : 1;
    if(i)starPath.lineTo(Math.sin(angle)*r,Math.cos(angle)*r);
    else starPath.moveTo(0,1);
  }
  starPath.closePath();
  const splinters=new T.InstancedMesh(cube,material('#ffffff'),72);
  const sparks=new T.InstancedMesh(new T.ShapeGeometry(starPath),new T.MeshBasicMaterial(),60);
  const batches=[splinters,sparks];
  for(const batch of batches) {
    batch.frustumCulled=false;
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
    scene.add(batch);
  }
  const pulse=new T.RingGeometry(.919,1,36);
  const rings=Array.from({length:6},()=>{
    const mesh=new T.Mesh(pulse,new T.MeshBasicMaterial({transparent:true,depthWrite:false}));
    scene.add(mesh);
    return mesh;
  });
  const shard=new T.Object3D(), ink=new T.Color();
  function impact(state:LagoonFrame) {
    let ringIndex=0, shake=0;
    splinters.count=sparks.count=0;
    flare.intensity=0;
    for (let index=state.events.length-1;index>=0;index--) {
      const e=state.events[index];
      const t=(state.frame-e.f)/state.fps;
      if(t>.85)break;
      if(t<0 || (e.t!=='break' && e.t!=='ko' && e.t!=='boom' && e.t!=='hit'))continue;
      const burst=e.t==='boom', ko=e.t==='ko', tap=e.t==='hit';
      if(tap&&(e.d<6||state.removed.has(e.id)||t>.27))continue;
      const size=burst ? e.r : ko ? 3 : tap ? 1.7 : 2.6;
      if(burst && t<.38 && !reduce.matches) {
        flare.position.set(e.x,e.y,3);
        flare.intensity=110*(1-t/.38)**2;
      }
      if((burst||ko) && t<.24 && !reduce.matches) {
        shake=Math.max(shake,(burst ? .175 : .1)*(1-t/.24)**2);
      }
      if(!tap && t<.35 && ringIndex<rings.length) {
        const ring=rings[ringIndex++];
        ring.visible=true;
        ring.position.set(e.x,e.y,1.45);
        ring.material.color.setHex(burst?0xffed86:ko?0xffffec:e.m==='glass'?0xa6faff:0xffd395);
        ring.material.opacity=(1-t/.35)*.92;
        ring.scale.setScalar(.44+size*(1-(1-t/.35)**2));
      }
      const count=reduce.matches ? 5 : burst ? 17 : tap ? 4 : 12;
      for(let i=0;i<count;i++) {
        const star=e.t!=='break'||i%4===0;
        const batch=star?sparks:splinters;
        if(batch.count>=batch.instanceMatrix.count)continue;
        const a=i*2.4+index, speed=size*(1.45+i%3*.54);
        const dist=(star ? .69 : .17)+t*speed;
        const fade=1-t/(tap ? .28 : .86);
        const height=e.y+Math.cos(a)*dist+4*t-9*t*t;
        if(height<floor-.14)continue;
        shard.position.set(e.x+Math.sin(a)*dist,height,1.44+Math.sin(i*5)*t*2);
        if(star) {
          shard.scale.setScalar((ko ? .43 : burst ? .39 : .263)*fade*(1+i%3*.21));
          shard.rotation.set(0,0,a+t*8);
          ink.setHex(i%3===0 ? 0xffffed : ko && i%3===1 ? 0xff8da8 : burst && i%3===1 ? 0xff8d24 : 0xffd02a);
        } else {
          shard.scale.set(.21,e.m==='wood' ? .75 : .426,.27).multiplyScalar(fade*(1+i%3*.23));
          shard.rotation.set(a,t*9,t*8+a);
          ink.set(palette[e.m][i%3]);
        }
        shard.updateMatrix();
        batch.setColorAt(batch.count,ink);
        batch.setMatrixAt(batch.count++,shard.matrix);
      }
    }
    for(const batch of batches) {
      batch.visible=batch.count>0;
      if(batch.visible) {
        batch.instanceMatrix.needsUpdate=true;
        batch.instanceColor!.needsUpdate=true;
      }
    }
    for(;ringIndex<rings.length;ringIndex++)rings[ringIndex].visible=false;
    return shake;
  }

  const focus=new T.Vector3();
  let width=0,height=0,inspect=0,first=true,prev=0,raf=0;
  let track=0, altitude=0, center=52.2, glide=0, spin=0, elevation=0;
  const shotPoint = new T.Vector3();
  let painted: LagoonFrame | undefined;
  let slowFrames=0, quality=1;
  let onScreen = true;
  const observer = new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; });
  observer.observe(canvas);
  const tick=(now:number)=>{
    raf=requestAnimationFrame(tick);
    if (document.hidden || !onScreen) return;
    const state=latest();
    if(!state.flying && now-prev<1000/30 && !first) return;
    const w=canvas.clientWidth, h=canvas.clientHeight;
    if(!w||!h) return;
    const resized=w!==width || h!==height;
    if ((reduce.matches || state.paused || state.flying) && state === painted && !resized) return;
    // Leave the DOM controls sharp while easing GPU pressure on slower phones.
    // Ignore the initial shader compile, orientation changes and long idle gaps.
    const interval=now-prev;
    if (resized) { slowFrames=0; quality=1; }
    else if (interval>70 && interval<500 && !state.paused) slowFrames++;
    else slowFrames=Math.max(0,slowFrames-1);
    const downshift=quality>.7 && slowFrames>=8;
    if (downshift) { quality*=.8; slowFrames=0; }
    if (!painted || state.flying || painted.flying || lastWorld!==state.world ||
        state.drawing!==painted.drawing || state.aim!==painted.aim || state.loaded!==painted.loaded) {
      renderer.shadowMap.needsUpdate=true;
    }
    painted=state;
    if(resized || downshift){
      width=w; height=h;
      renderer.setPixelRatio(quality*Math.min(devicePixelRatio||1,1.6,1580/width,900/height));
      renderer.setSize(width,height,false);
      camera.aspect=width/height;
    }
    if(lastWorld!==state.world) rebuild(state.world);
    const time=reduce.matches?0:now/1000;
    lighting(state.course);
    updateWater(time, state.course);
    const {wind,aim,ball}=state;
    mast.visible=!!wind;
    flag.scale.x=wind>0?1:-1;
    flag.rotation.z=.05*Math.sin(time*4)-.16/Math.max(.5,Math.abs(wind))*Math.sign(wind);
    const theta=aim.angle*Math.PI/180;
    const release = state.flying && !reduce.matches ? state.frame/state.fps : 1;
    const snap = .107;
    const tension = release < snap ? Math.cos(release/snap*Math.PI/2) :
      release < .45 ? -.22*Math.sin((release-snap)*39)*Math.exp(-(release-snap)*12) : 0;
    const stretch=state.loaded ? 1 : tension;
    const power=state.loaded && !state.drawing ? 0 : aim.power;
    // Shorten the draw for steep shots to keep the basket above the deck.
    // Its centre still travels along the exact launch vector.
    const clearance=1.49+1.68*ease((64-aim.angle)/30);
    const distancePulled=power*Math.min(5.84,clearance/Math.sin(theta));
    const pos=V(origin.x-stretch*distancePulled*Math.cos(theta),
      origin.y-stretch*distancePulled*Math.sin(theta),0);
    const nestAngle=.06+power*theta*.33;
    pouch.position.copy(pos);
    pouch.rotation.z=nestAngle*stretch;
    for (const [i,fork] of forks.entries()) {
      fork.branch.rotation.z=stretch*(.013+.058*power);
      const end=fork.end.clone().applyQuaternion(fork.branch.quaternion).add(root);
      const grip=anchors[i].clone().applyQuaternion(pouch.quaternion).add(pos);
      connect(fork.band,end,grip,.237-.056*power*Math.abs(stretch));
    }
    for(const b of Object.values(birds)) b.visible=false;
    const animal=birds[aim.ammo];
    animal.visible=state.loaded||!!ball;
    if(ball) {
      animal.position.set(ball[1]/100,ball[2]/100,0);
      if (release < snap) animal.position.lerp(pos, 1-ease(release/snap));
      const before=state.trail[0];
      const direction=before?Math.atan2(ball[2]-before[2],Math.max(10,ball[1]-before[1])):theta;
      animal.rotation.z=T.MathUtils.lerp(nestAngle,direction*.6,ease(release/.14));
      animal.scale.setScalar(1.31+.52*(1-ease(release/.19))+.38*ease((ball[2]/100-20)/24));
    } else {
      animal.position.copy(pos);
      animal.rotation.z=nestAngle;
      animal.scale.setScalar(state.gripping ? 1.96 : 1.83);
    }
    animateAnimal(animal,time,!!ball);
    birdShadow.visible=animal.visible && animal.position.x>19 && animal.position.x<93;
    birdShadow.position.x=animal.position.x+.14;
    birdShadow.scale.x=2.63-Math.min(1.26,(animal.position.y-floor)*.086);
    birdShadow.scale.y=birdShadow.scale.x*.55;
    unitShadow.opacity=.85;
    const fired = state.abilityFrame ?? -100;
    const phase = (state.frame-fired) / state.fps;
    const empowered = phase >= 0 && phase < .66;
    skillRing.visible = empowered && !reduce.matches;
    if (skillRing.visible) {
      if(ball) shotPoint.set(ball[1]/100,ball[2]/100,1.35);
      else {
        const burst = state.events.find(e=>e.t==='boom');
        if (burst?.t==='boom') shotPoint.set(burst.x,burst.y,1.35);
        else skillRing.visible=false;
      }
      skillPaint.color.setHex(wakes[aim.ammo]);
      skillPaint.opacity=.94*(1-phase/.66);
      skillRing.position.copy(shotPoint);
      skillRing.scale.setScalar(1.25+phase*5);
      skillRing.rotation.y=aim.ammo==='bomb'?0:1.04;
    }
    let pigIndex=0;
    for(const body of state.world.bodies) {
      const id=body.id;
      const obj=pieces.get(id)!;
      obj.visible=!state.removed.has(id);
      if(!obj.visible)continue;
      const pose=state.poses?.get(id);
      obj.position.set(pose?pose[1]/100:body.x,pose?pose[2]/100:body.y,0);
      obj.rotation.z=pose?pose[3]/1000:body.a;
      if(body.kind==='royal') {
        const shade=footing[pigIndex++];
        shade.visible=true;
        shade.rotation.set(-Math.PI/2,0,0);
        shade.position.set(obj.position.x,obj.position.y-body.r+.025,0);
        const scale=state.fort ? 1.1 : 1.51;
        shade.scale.set(scale*1.2,scale*.67,1);
        obj.position.y+=scale-body.r-.016;
        obj.scale.setScalar(scale);
        animateAnimal(obj,time?time+id*.73:0,false);
      } else {
        const crack=cracks.get(id);
        if (crack) crack.visible=body.hp<body.maxHp || state.events.some(e=>e.t==='hit'&&e.id===id);
      }
    }
    for(;pigIndex<footing.length;pigIndex++) footing[pigIndex].visible=false;
    aimDots(state);
    wake(state,empowered);
    const recoil=impact(state);
    const elapsed=Math.min(.12,(now-prev)/1000);
    prev=now;
    const goal=state.inspect&&!state.flying?1:0;
    const damp=(value:number,target:number,speed:number) => reduce.matches ? target :
      T.MathUtils.damp(value,target,speed,elapsed);
    inspect=state.drawing || state.gripping ? 0 : damp(inspect,goal,8);
    spin=damp(spin,state.orbit,16);
    elevation=damp(elevation,state.tilt,16);
    const traveled=ball?ball[1]/100:36;
    const struck=state.events.some(e=>(e.t==='hit'||e.t==='ko'||e.t==='break'||e.t==='boom') && e.x>62);
    // Truck alongside the bird while it is airborne, then arc around the
    // landing site. Never move the eye while a player is drawing the sling.
    const flight=state.flying && !reduce.matches;
    const travel=flight ? (struck ? 1 : ease((traveled-38)/33)) : 0;
    glide=flight ? damp(glide,ball || struck ? ease(release/.48) : 0,10) : 0;
    track=flight ? damp(track,travel,8) : 0;
    center=damp(center,struck ? 76 : T.MathUtils.clamp(traveled+9,48,76),12);
    const high=ball ? Math.max(0,ball[2]/100-16) : 0;
    altitude=flight ? Math.max(high,damp(altitude,high,7)) : high;
    const lerp=T.MathUtils.lerp;
    // Keep four-storey roofs below the score bar without hiding the sling.
    const span=state.fort ? Math.max(30.5,60/camera.aspect) : Math.max(28.6,59/camera.aspect);
    const crop=state.fort ? Math.max(28,31/camera.aspect) : Math.max(24.5,24/camera.aspect);
    const follow=Math.max(20+(state.fort ? 8 : 4.7)*track,29/camera.aspect);
    const viewHeight=lerp(lerp(span,follow,glide),crop,inspect)+altitude*(reduce.matches?1.52:.68);
    const base=floor+span*(state.fort ? .245 : .205);
    const target=lerp(lerp(base,11.2+track*(state.fort ? 1.3 : .45),glide),state.fort ? 12.5 : 11.96,inspect);
    focus.set(lerp(lerp(52.2,center,glide),state.fort ? 75 : 76,inspect),target+altitude*(reduce.matches?.5:.86),0);
    focus.x+=recoil*Math.cos(state.frame*1.18);
    focus.y+=recoil*Math.sin(state.frame*1.67);
    const distance=lerp(lerp(54,32,glide),27,inspect);
    const pitch=lerp(lerp(state.fort ? .19 : .236,.316,glide),.35+elevation,inspect);
    const yaw=lerp(lerp(state.fort ? -.35 : -.436,.272,track),(state.fort ? .2 : .43)+spin,inspect);
    camera.position.set(focus.x+distance*Math.sin(yaw)*Math.cos(pitch),focus.y+distance*Math.sin(pitch),distance*Math.cos(yaw)*Math.cos(pitch));
    camera.fov=2*Math.atan(viewHeight/(2*distance))*180/Math.PI;
    camera.lookAt(focus);
    camera.updateProjectionMatrix();
    renderer.render(scene,camera);
    if(first){first=false;onPaint();}
  };
  raf=requestAnimationFrame(tick);

  return ()=>{
    cancelAnimationFrame(raf);
    observer.disconnect();
    const materials=new Set<T.Material>(colors.values());
    const shapes=new Set<T.BufferGeometry>();
    const gather=(object:T.Object3D)=>{
      if(!(object instanceof T.Mesh))return;
      if(object instanceof T.InstancedMesh) object.dispose();
      shapes.add(object.geometry);
      for(const mat of [object.material].flat())materials.add(mat);
    };
    scene.traverse(gather);
    targets.forEach(g=>g.traverse(gather));
    templates.forEach(g=>g.traverse(gather));
    shapes.forEach(geo=>geo.dispose());
    materials.forEach(mat=>{if ('map' in mat && mat.map instanceof T.Texture) mat.map.dispose();mat.dispose();});
    light.shadow.dispose();
    renderer.dispose();
  };
}
