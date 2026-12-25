import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { PLATEAU_Y } from '@/lib/fortress/content';
import { launcherPosition, type WorldState } from '@/lib/fortress/world';
import type { FramePose, ShotEvent } from '@/lib/fortress/physics';
import { lagoonPosition, type Throw } from '@/lib/lagoon/engine';
import { animateAnimal, bird, pig } from './animals';
import { coast } from './coast';

export interface LagoonFrame {
  world: WorldState;
  aim: Throw;
  flying: boolean;
  loaded: boolean;
  inspect: boolean;
  orbit: number;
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

// The collision solver supplies the X/Y poses. Depth, lighting, scenery and
// the tracking camera are presentation only, so both devices replay the same shot.
export function openArena(canvas: HTMLCanvasElement, latest: () => LagoonFrame, onPaint: () => void) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(25, 2, .5, 450);
  scene.fog = new T.Fog('#ffdcbb', 108, 280);
  const light = new T.DirectionalLight('#ffe5b3', 2.1);
  light.position.set(-20, 40, 24);
  scene.add(new T.HemisphereLight('#fff7ee', '#e1a388', 2), light);
  const rim = new T.DirectionalLight('#ffe1a2', 1.15);
  rim.position.set(7, 5, -10);
  scene.add(rim);
  const updateWater = coast(scene);
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const colors = new Map<string, T.MeshLambertMaterial>();
  function material(color: string) {
    if (!colors.has(color)) colors.set(color, new T.MeshLambertMaterial({ color }));
    return colors.get(color)!;
  }
  const cube = new T.BoxGeometry(1, 1, 1);
  const tube = new T.CylinderGeometry(1, 1, 1, 12);
  const globe = new T.SphereGeometry(1, 12, 8);
  const plain = new T.MeshBasicMaterial({ color: '#ffffde' });
  const gold = new T.MeshBasicMaterial({ color: '#ffbf43' });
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
  const unitShadow = new T.MeshBasicMaterial({ color:'#4c2a28', transparent:true, opacity:.29, depthWrite:false });
  const disk = new T.CircleGeometry(1, 24);
  function shadow(x: number, y: number, z: number, w: number) {
    const m = solid(scene, disk, unitShadow, x,y,z);
    m.rotation.x = -Math.PI/2;
    m.scale.set(w,w*.65,1);
  }
  // Timber landing, held above the water on painted piles.
  const floor = PLATEAU_Y;
  // Three draw calls for the whole pier, independent of plank count.
  function row(geometry:T.BufferGeometry, count:number, start:number, stride:number, y:number, z:number, size:T.Vector3, tint:string[]) {
    const mesh = new T.InstancedMesh(geometry, material('#ffffff'), count);
    const transform = new T.Matrix4();
    for(let i=0;i<count;i++) {
      mesh.setMatrixAt(i,transform.makeScale(size.x,size.y,size.z).setPosition(start+i*stride,y,z));
      mesh.setColorAt(i,new T.Color(tint[i%tint.length]));
    }
    scene.add(mesh);
  }
  row(cube,37,20,2,floor-.21,0,new T.Vector3(1.97,.42,4.6),['#cd814c','#e09858','#d38c55','#df9a65']);
  row(tube,19,20,4,floor-2.3,1.6,new T.Vector3(.37,3.8,.37),['#663c30']);
  row(tube,19,20,4,floor-.99,1.6,new T.Vector3(.39,.24,.39),['#e2b45f']);
  box(scene,'#7d3c2a',74,.6,3.9,56,floor-.72,0);
  box(scene,'#f1bb7c',74,.12,.2,56,floor-.55,2);
  shadow(36,floor+.03,0,2.6);
  const root = new T.Vector3(36,6.9,0);
  const tips = [new T.Vector3(35.15,10.15,-1), new T.Vector3(36.86,10.15,1)];
  connect(solid(scene,tube,'#994323'),new T.Vector3(36,floor,0),root,.61);
  for (let i=0;i<4;i++) solid(scene,tube,'#ffba48',36,4.5+.28*i,0).scale.set(.65,.17,.65);
  const straps = tips.map(tip => {
    connect(solid(scene,tube,'#b55928'),root,tip,.42);
    for (let i=0;i<3;i++) {
      const start = root.clone().lerp(tip,.72+i*.08);
      const end = root.clone().lerp(tip,.775+i*.08);
      connect(solid(scene,tube,'#ffc55a'),start,end,.45);
    }
    solid(scene,globe,'#763621',tip.x,tip.y,tip.z).scale.setScalar(.45);
    return solid(scene,tube,'#462635');
  });
  const birds = { stone:bird('stone'), iron:bird('iron'), bomb:bird('bomb') };
  scene.add(...Object.values(birds));
  const targets = Array.from({length:3},()=>pig());
  const dots = Array.from({length:18},()=>solid(scene,globe,plain));
  const plume = Array.from({length:10},()=>solid(scene,globe,gold));
  const mast = new T.Group();
  mast.position.set(27,4,-1.2);
  scene.add(mast);
  const pole = solid(mast,tube,'#714235',0,4.1);
  pole.scale.set(.11,8.2,.11);
  solid(mast,globe,'#ffc750',0,8.25).scale.setScalar(.22);
  const flag = new T.Group();
  flag.position.y = 7.2;
  mast.add(flag);
  for(let i=0;i<5;i++){
    const stripe = solid(flag,new T.CylinderGeometry(.58-i*.08,.66-i*.08,.62,10),i%2?'#fff6d5':'#e54e27',.4+.6*i,-.04*i,0);
    stripe.rotation.z = -Math.PI/2;
  }

  // Cache reusable blocks by dimensions. A change of seat or an automatic
  // rebuild can bring the same body ID back on a different course.
  const templates = new Map<string,T.Group>();
  const pieces = new Map<number,T.Group>();
  const metal = new T.CylinderGeometry(.09,.09,.08,8);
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
      const [color,edge,highlight] = palette[kind];
      const depth = 1.65;
      solid(original,new RoundedBoxGeometry(w,h,depth,1,.075),color);
      const vertical = h>w;
      const details = new T.Group();
      details.rotation.z = vertical ? Math.PI/2 : 0;
      original.add(details);
      const span=Math.max(w,h), width=Math.min(w,h);
      box(details,highlight,span-.15,.068,.04,0,width*.33,.83);
      box(details,edge,span-.15,.078,.04,0,-width*.34,.83);
      if(kind==='glass'){
        for (const x of [-.24,-.13,.18]) box(details,highlight,.14,width*.66,.035,x*span,0,.83).rotation.z=-.56;
      } else {
        for (const s of [-1,1]) solid(details,metal,edge,(span/2-.3)*s,0,.839).rotation.x=Math.PI/2;
      }
      const crack = new T.Group();
      crack.name = 'crack';
      details.add(crack);
      const split = [-.4,-.15,-.25,.17,.02,.38];
      for (let i=0;i<split.length-1;i++) {
        const a=new T.Vector3(split[i]*width,(.5-i*.2)*width,.87);
        const b=new T.Vector3(split[i+1]*width,(.3-i*.2)*width,.87);
        connect(solid(crack,tube,edge),a,b,.048);
      }
      templates.set(key,original);
    }
    return original.clone();
  }
  const cracks = new Map<number,T.Object3D>();
  const footing = Array.from({length:3},()=>solid(scene,disk,unitShadow));
  const skillRing = solid(scene,new T.RingGeometry(.92,1,36),gold);
  const flare = new T.PointLight(0xffa32a,0,13,2);
  scene.add(flare);
  let lastWorld: WorldState | undefined;
  function rebuild(world:WorldState) {
    pieces.forEach(m=>scene.remove(m));
    pieces.clear();
    cracks.clear();
    targets.forEach(m=>{m.visible=false;});
    let slot=0;
    for(const body of world.bodies) {
      const piece = body.kind==='royal' ? targets[slot++] : block(body.material,body.w,body.h);
      if (!piece) continue;
      scene.add(piece);
      pieces.set(body.id,piece);
      const crack = piece.getObjectByName('crack');
      if (crack) cracks.set(body.id,crack);
    }
    lastWorld=world;
  }

  // Pool the splinters rather than creating geometry during a collapse.
  const fragments = Array.from({length:54},()=>solid(scene,cube,gold));
  const rings = Array.from({length:6},()=>solid(scene,new T.RingGeometry(.91,1,28),plain));
  function impact(state:LagoonFrame) {
    let n=0, k=0;
    flare.intensity=0;
    for (let index=state.events.length-1;index>=0;index--) {
      const e=state.events[index];
      const t=(state.frame-e.f)/state.fps;
      if (t<0 || t>.85 || (e.t!=='break'&&e.t!=='ko'&&e.t!=='boom')) continue;
      if (k>=rings.length) break;
      const burst=e.t==='boom', size=burst ? 5.5 : 2.6;
      const mat=e.t==='break'?material(palette[e.m][0]):gold;
      if (burst && t<.38 && !reduce.matches) {
        flare.position.set(e.x,e.y,3);
        flare.intensity=94*(1-t/.38)**2;
      }
      const ring=rings[k++];
      ring.position.set(e.x,e.y,1.1);
      ring.visible=t<.32;
      ring.scale.setScalar(.08+size*t/.32);
      for(let i=0;i<9;i++) {
        const f=fragments[n++];
        f.visible=true;
        f.material=mat;
        const a=i*2.4+index, v=size*(1.4+i%3*.45);
        f.position.set(e.x+Math.sin(a)*t*v,e.y+Math.cos(a)*t*v+3*t-8*t*t,1+Math.sin(i*5)*t*2);
        f.scale.set(.12,.37,.17).multiplyScalar((1-t/.85)*(burst?2:1));
        f.rotation.set(a,t*9,t*8+a);
      }
    }
    for(;n<fragments.length;n++) fragments[n].visible=false;
    for(;k<rings.length;k++) rings[k].visible=false;
  }

  const focus=new T.Vector3();
  let width=0,height=0,inspect=0,first=true,prev=0,raf=0;
  let track=0, altitude=0, center=56.5;
  const shotPoint = new T.Vector3();
  let painted: LagoonFrame | undefined;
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
    if (reduce.matches && state === painted && w===width && h===height) return;
    painted=state;
    if(w!==width || h!==height){
      width=w; height=h;
      renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.6,1580/width,900/height));
      renderer.setSize(width,height,false);
      camera.aspect=width/height;
    }
    if(lastWorld!==state.world) rebuild(state.world);
    const time=reduce.matches?0:now/1000;
    updateWater(time);
    const {wind,aim,ball}=state;
    mast.visible=!!wind;
    flag.scale.x=wind>0?1:-1;
    flag.rotation.z=.05*Math.sin(time*4)-.16/Math.max(.5,Math.abs(wind))*Math.sign(wind);
    const theta=aim.angle*Math.PI/180;
    const release = state.flying && !reduce.matches ? state.frame/state.fps : 1;
    const tension = release<.35 ? Math.cos(release*42)*Math.exp(-release*13) : 0;
    const draw=(state.loaded ? 1 : tension)*Math.min(4.9,1.5+aim.power*3.5);
    const pos=new T.Vector3(origin.x-draw*Math.cos(theta),origin.y-draw*Math.sin(theta),0);
    for(const [i,tip] of tips.entries()) connect(straps[i],tip,pos,.13);
    for(const b of Object.values(birds)) b.visible=false;
    const animal=birds[aim.ammo];
    animal.visible=state.loaded||!!ball;
    if(ball) {
      animal.position.set(ball[1]/100,ball[2]/100,0);
      if (release < .055) animal.position.lerp(pos, 1-ease(release/.055));
      const before=state.trail[0];
      animal.rotation.z=before?Math.atan2(ball[2]-before[2],Math.max(10,ball[1]-before[1]))*.6:theta;
      animal.scale.setScalar(1.07+.44*(1-ease(release/.15)));
    } else {
      animal.position.copy(pos);
      animal.rotation.z=theta*.35;
      animal.scale.setScalar(1.51);
    }
    animateAnimal(animal,time,!!ball);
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
      skillRing.position.copy(shotPoint);
      skillRing.scale.setScalar(1.25+phase*5);
      skillRing.rotation.y=aim.ammo==='bomb'?0:1.04;
    }
    let pigIndex=0;
    for(const [id,obj] of pieces) {
      obj.visible=!state.removed.has(id);
      if(!obj.visible)continue;
      const body=state.world.bodies.find(b=>b.id===id)!;
      const pose=state.poses?.get(id);
      obj.position.set(pose?pose[1]/100:body.x,pose?pose[2]/100:body.y,0);
      obj.rotation.z=pose?pose[3]/1000:body.a;
      if(body.kind==='royal') {
        const shade=footing[pigIndex++];
        shade.visible=true;
        shade.rotation.set(-Math.PI/2,0,0);
        shade.position.set(obj.position.x,obj.position.y-body.r+.025,0);
        shade.scale.set(1.1,.74,1);
        obj.scale.setScalar(1.19);
        animateAnimal(obj,time?time+id*.73:0,false);
      } else {
        const crack=cracks.get(id);
        if (crack) crack.visible=body.hp<body.maxHp || state.events.some(e=>e.t==='hit'&&e.id===id);
      }
    }
    for(;pigIndex<footing.length;pigIndex++) footing[pigIndex].visible=false;
    dots.forEach((dot,i)=>{
      const t=(i+1)*.09;
      const {x,y}=lagoonPosition(aim,wind,t);
      dot.visible=state.loaded&&y>floor+.2;
      dot.position.set(x,y,0);
      dot.scale.setScalar(.26-i*.008);
    });
    plume.forEach((dot,i)=>{
      const last=state.trail[i];
      dot.visible=!!ball&&!!last;
      dot.material=empowered && i%2===0 ? plain : gold;
      if(last) dot.position.set(last[1]/100,last[2]/100,0);
      dot.scale.setScalar(.32-i*.024);
    });
    impact(state);
    const elapsed=Math.min(.12,(now-prev)/1000);
    prev=now;
    const goal=state.inspect&&!state.flying?1:0;
    inspect=reduce.matches?goal:inspect+(goal-inspect)*(1-Math.exp(-elapsed*9));
    const traveled=ball?ball[1]/100:0;
    const approach=state.flying&&!reduce.matches ? ease((traveled-42)/28) : 0;
    const struck=state.events.some(e=>(e.t==='hit'||e.t==='ko'||e.t==='break'||e.t==='boom') && e.x>62);
    // Follow the projectile until contact, then ease into the collapse. Keeping
    // the whole tower in the frustum matters for low shots under the high deck.
    const close=state.flying && !reduce.matches && struck ? 1 : approach;
    const damping=1-Math.exp(-elapsed*11);
    const follow=inspect>.01 || struck ? 76 : T.MathUtils.clamp(traveled,56.5,79);
    const high=ball ? Math.max(0,ball[2]/100-15) : 0;
    if(!state.flying || reduce.matches) { track=0; altitude=high; center=follow; }
    else {
      track+=(close-track)*damping;
      altitude+=(high-altitude)*damping;
      center+=(follow-center)*damping;
    }
    const zoom=Math.max(inspect,track*.94);
    const span=Math.max(23,66/camera.aspect);
    const crop=Math.max(18.6,25/camera.aspect);
    const viewHeight=Math.max(T.MathUtils.lerp(span,crop,zoom),altitude+18);
    focus.set(56.5+(center-56.5)*zoom, floor+viewHeight*(.30+zoom*.098)+altitude*.28,0);
    const distance=76-zoom*44;
    const pitch=.17+.07*zoom, yaw=-.058+.22*zoom+inspect*state.orbit;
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
    const materials=new Set<T.Material>([...colors.values(),plain,gold]);
    const shapes=new Set<T.BufferGeometry>([metal]);
    const gather=(object:T.Object3D)=>{
      if(!(object instanceof T.Mesh))return;
      if(object instanceof T.InstancedMesh) object.dispose();
      shapes.add(object.geometry);
      for(const mat of [object.material].flat())materials.add(mat);
    };
    scene.traverse(gather);
    templates.forEach(g=>g.traverse(gather));
    shapes.forEach(geo=>geo.dispose());
    materials.forEach(mat=>{if ('map' in mat && mat.map instanceof T.Texture) mat.map.dispose();mat.dispose();});
    renderer.dispose();
  };
}
