import * as T from 'three';
import { bend, ROAD, TRACK } from '@/lib/racing/engine';
import { padArt } from './padArt';

export { ROAD };
const EDGE = 12;
const v = (x:number, y:number, z:number) => new T.Vector3(x,y,z);
const sine = Math.sin, cosine = Math.cos;
const fraction = (n:number) => T.MathUtils.euclideanModulo(sine(727.414*n + 2.8) * 7354.21, 1);

// Integrate signed curvature along the course, in metres, rather than bending
// a flat image. Cars and scenery sample the same arc-length coordinate system.
const stations = [{x:0,z:0,yaw:0}];
for(let i=1;i<=TRACK+400;i++) {
  const p = stations[i-1];
  const yaw = p.yaw + (i<TRACK ? bend(i) * .0049 : 0);
  stations.push({x:p.x+sine(yaw),z:p.z-cosine(yaw),yaw});
}
function elevation(s:number) { return 2.1*sine(s*.014)+1.16*sine(s*.025); }
export function station(s:number) {
  const step = Math.max(0, Math.min(stations.length - 1, Math.floor(s)));
  const p = stations[step];
  const sin=sine(p.yaw), cos=cosine(p.yaw);
  const x=p.x+(s-step)*sin, z=p.z-(s-step)*cos, y=elevation(s);
  return {
    yaw:p.yaw, pitch:Math.atan(elevation(s+.5)-elevation(s-.5)),
    at:(side:number, lift=0)=> v(x+side*cos, y+lift, z+side*sin),
  };
}

// Every section is batched by material so passing hundreds of fence segments,
// palms and bridge cables costs only a few draws on a phone.
type Point = T.Vector3;
class Batch {
  pos:number[]=[];
  rgb:number[]=[];
  uv:number[]=[];
  index:number[]=[];
  color=new T.Color();
  face(a:Point,b:Point,c:Point,d:Point,tint:number, shade=1, u=0, w=1) {
    const off=this.pos.length/3;
    this.pos.push(a.x,a.y,a.z,b.x,b.y,b.z,c.x,c.y,c.z,d.x,d.y,d.z);
    const {r,g,b:blue}=this.color.setHex(tint).multiplyScalar(shade);
    for(let i=0;i<4;i++) this.rgb.push(r,g,blue);
    this.index.push(off,off+1,off+2,off,off+2,off+3);
    this.uv.push(0,u,1,u,1,w,0,w);
  }
  beam(a:Point, b:Point, r:number, color:number) {
    const delta=b.clone().sub(a).normalize();
    const across=delta.clone().cross(Math.abs(delta.y)>.96?v(0,0,1):v(0,1,0)).normalize().multiplyScalar(r);
    const high=delta.cross(across).normalize().multiplyScalar(r);
    const ring = (p:Point) => [
      p.clone().sub(across).sub(high),p.clone().add(across).sub(high),
      p.clone().add(across).add(high),p.clone().sub(across).add(high),
    ];
    const l=ring(a), h=ring(b);
    for(let j=0;j<4;j++) {
      const n=(j+1)%4;
      this.face(l[j],l[n],h[n],h[j],color,[1,.65,.51,.87][j]);
    }
    this.face(h[0],h[1],h[2],h[3],color);
  }
  mount(group:T.Group,material:T.Material) {
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(this.pos,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(this.rgb,3));
    geo.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2));
    geo.setIndex(this.index);
    group.add(new T.Mesh(geo,material));
  }
}

export function texture(w:number,h:number, paint:(c:CanvasRenderingContext2D)=>void) {
  const canvas=document.createElement('canvas');
  canvas.width=w;
  canvas.height=h;
  paint(canvas.getContext('2d')!);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  return map;
}

// A tile is 24 m across and 24 m long. All white lines are in the diffuse
// map, so no coplanar meshes flicker when viewed from a low chase camera.
function asphalt() {
  const map=texture(1024,1024,c=>{
    const g=c.createLinearGradient(0,0,1024,0);
    for(const [n,tint] of [[0,'#423b55'],[.28,'#544b65'],[.52,'#796277'],[.74,'#534765'],[1,'#3f3853']] as const) g.addColorStop(n,tint);
    c.fillStyle=g;
    c.fillRect(0,0,1024,1024);
    const fill=(x:number,y:number,w:number,h:number,color:string)=>{
      c.fillStyle=color;
      c.fillRect(Math.round(512+x*512/EDGE),Math.round(y*1024/24),Math.ceil(w*512/EDGE),Math.ceil(h*1024/24));
    };
    for(const sign of [-1,1]) {
      fill(sign<0?-EDGE:ROAD,0,EDGE-ROAD,24,'#b68572');
      fill(sign<0?-EDGE:EDGE-.6,0,.6,24,'#765065');
      fill(sign<0?-ROAD:ROAD-.46,0,.46,24,'#fff3cf');
      fill(sign<0?-ROAD+.57:ROAD-.67,0,.10,24,'#ffc777');
      for (let j=0;j<8;j++) if(j%2===0) fill(sign<0?-ROAD:ROAD-.46,3*j,.46,3,'#ef4c47');
      for (const start of [0,8,16]) {
        fill(sign*ROAD*.5-.085,start,.17,3.9,'#fff4d7');
        if (sign>0) fill(-.085,start,.17,3.9,'#ffdf95');
      }
      for(const x of [.82,3.26,4.86]) {
        for(let i=0;i<24;i++) fill(sign*x+.052*(i-12),0,.058,24,'rgba(29,22,49,'+(.078*Math.sin(i/24*Math.PI))+')');
      }
    }
    const pixels=c.getImageData(0,0,1024,1024);
    let seed=859;
    for (let i=0;i<pixels.data.length;i+=4) {
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const d=(seed/4294967296-.5)*32;
      for(let j=0;j<3;j++) pixels.data[i+j]+=d;
    }
    c.putImageData(pixels,0,0);
  });
  map.wrapT=T.RepeatWrapping;
  map.anisotropy=4;
  return map;
}

function palm(batch:Batch,s:number,side:number) {
  const {at}=station(s);
  const x=side*(14+fraction(s)*2);
  const height=8+fraction(s+3)*4;
  const crown=at(x-side*.58,height);
  batch.beam(at(x,-3),at(x,height*.48),.28,0x633c49);
  batch.beam(at(x,height*.48),crown,.19,0x985749);
  for(let leaf=0;leaf<10;leaf++) {
    const angle=leaf*Math.PI*.2+s;
    const reach=3+1.45*fraction(s+leaf);
    const blade=(t:number,u:number)=>crown.clone().add(v(
      reach*t*cosine(angle)+u*sine(angle),
      sine(Math.PI*t)*1.3-(leaf%3)*t-.46*Math.abs(u),
      reach*t*sine(angle)-u*cosine(angle)));
    for(let i=0;i<4;i++) {
      const t=i/4,q=(i+1)/4;
      for(const k of [-1,1]) batch.face(blade(t,0),blade(q,0),blade(q,.57*k*sine(q*Math.PI)),blade(t,.57*k*sine(t*Math.PI)),k>0?0x166060:0x153951,1+leaf%3*.17);
    }
  }
}

const pylons=[92,196,992,1096,1900,2004,2352,2456,3588,3692,4564,4668];
function crossing(batch:Batch,s:number) {
  const {at}=station(s);
  for(const side of [-1,1]) {
    const foot=at(side*17,-5), peak=at(side*3,29);
    batch.beam(foot,peak,.68,0xe08a65);
    batch.beam(foot.clone().add(v(0,0,.7)),peak.clone().add(v(0,0,.7)),.18,0xffdc91);
    for(let i=-7;i<=7;i++) {
      if(i===0)continue;
      const anchor=station(s+i*6.7).at(side*12.25,.95);
      const tip=foot.clone().lerp(peak, .68+Math.abs(i)*.044);
      batch.beam(anchor,tip,.052,0xffe3a2);
    }
  }
  batch.beam(at(-3,28.55),at(3,28.55),.72,0xffb16a);
  batch.beam(at(-7.7,15.5),at(7.7,15.5),.48,0x9d5263);
}

function gantry(group:T.Group,batch:Batch,s:number,length:number) {
  const {at,yaw}=station(s);
  const title=s===length?'FINISH':s===28?'EKO CIRCUIT':(length-s)+' M';
  const map=texture(1024,128,c=>{
    c.fillStyle='#211d40'; c.fillRect(0,0,1024,128);
    for(let i=0;i<32;i++) for(let j=0;j<4;j++) {
      if((i+j)%2===0 && (i<7||i>24)) { c.fillStyle='#ffdf96'; c.fillRect(i*32,j*32,32,32); }
    }
    c.fillStyle='#fff4d6'; c.font='italic 900 76px sans-serif';
    c.textAlign='center'; c.fillText(title,512,92,508);
  });
  const sign=new T.Mesh(new T.PlaneGeometry(23.8,2.975),new T.MeshBasicMaterial({map}));
  sign.position.copy(at(0,6.5));
  sign.rotation.y=-yaw;
  group.add(sign);
  for (const side of [-1,1]) {
    batch.beam(at(side*11.84,0),at(side*11.84,7.9),.23,0x353049);
    batch.beam(at(-11.84,6.5+side*1.54),at(11.84,6.5+side*1.54),.092,0x8bffe7);
  }
  if(s===length) for(let j=0;j<2;j++) for(let i=-10;i<10;i++) {
    const a=station(s+j*.8),b=station(s+(j+1)*.8);
    batch.face(a.at(i*.8,.035),a.at((i+1)*.8,.035),b.at((i+1)*.8,.035),b.at(i*.8,.035),(j+i)%2?0x252139:0xfffbe4);
  }
}

export function createCourse(scene:T.Scene,length=TRACK,showPads=true) {
  const solid=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
  const tar=new T.MeshBasicMaterial({map:asphalt(),side:T.DoubleSide});
  const chunks=new Map<number,T.Group>();
  function build(start:number) {
    const group=new T.Group(), road=new Batch(), batch=new Batch();
    for(let s=start;s<start+100;s+=4) {
      const a=station(s).at, b=station(s+4).at;
      road.face(a(-EDGE),a(EDGE),b(EDGE),b(-EDGE),0xffffff,1,s/24,(s+4)/24);
      if (showPads) {
        const stripes = padArt.get(s);
        if (stripes) for (const { ink, lift, points } of stripes) {
          const [p,q,r,t] = points.map(([x,depth]) => a(x,lift).lerp(b(x,lift),depth));
          batch.face(p,q,r,t,parseInt(ink.slice(1),16));
        }
      }
      if(pylons.includes(s)) crossing(batch,s);
      if(s===28 || (s>0 && s<=length && (s%800===0 || s===length-200))) gantry(group,batch,s,length);
      const onBridge=pylons.some(d=>Math.abs(d-s)<53);
      for(const side of [-1,1]) {
        const edge=11.95*side;
        const tint=s%8===0 ? 0xffac47 : 0x2a2b4b;
        batch.face(a(edge,-.55),b(edge,-.55),b(edge,.66),a(edge,.66),tint);
        batch.face(a(edge,.66),b(edge,.66),b(12.5*side,.66),a(12.5*side,.66),0xffdf96);
        batch.beam(a(12.22*side,1.04),b(12.22*side,1.04),.066,0x623e5a);
        batch.beam(a(12.22*side,.64),a(12.22*side,1.06),.081,0x382947);
        if(s%32===0) {
          batch.beam(a(side*12.4,0),a(side*12.4,6.2),.082,0x322942);
          batch.beam(a(side*12.4,6.2),a(side*10.35,7.14),.078,0x6c4a62);
          batch.beam(a(side*10.35,7.14),a(side*7,7.14),.13,0xffedba);
        }
        if(!onBridge && s%24===(side<0 ? 4 : 16)) palm(batch,s,side);
        if(s%16===0 && side*bend(s)<-.28) {
          const x=side*11.97;
          batch.beam(a(x,.6),a(x,2.6),.08,0x271b35);
          const pt=(dx:number,y:number)=>a(x-side*dx,y+2.38).add(v(0,0,.16));
          batch.face(a(x-1,1.46),a(x+1,1.46),a(x+1,3.3),a(x-1,3.3),0x211932);
          for(const sign of [-1,1]) batch.face(pt(-.8,.75*sign),pt(-.04,.75*sign),pt(.77,0),pt(.01,0),0xffc85b);
        }
      }
    }
    batch.mount(group,solid);
    road.mount(group,tar);
    scene.add(group);
    chunks.set(start,group);
  }
  // Keep only the nearby road in memory. Leave enough behind the camera
  // for a network correction and ahead for the far clipping plane.
  let current=-Infinity;
  return (distance:number)=> {
    const start=Math.floor(distance/100)*100;
    if (start===current) return;
    current=start;
    const from=Math.max(-100,start-100);
    const to=Math.min(length+200,start+400);
    for (const [s,section] of chunks) {
      if (s>=from && s<=to) continue;
      scene.remove(section);
      chunks.delete(s);
      for (const mesh of section.children) {
        if (!(mesh instanceof T.Mesh)) continue;
        mesh.geometry.dispose();
        // Only gantry signs have their own texture. The asphalt and
        // vertex-colour materials live for the entire race.
        if (mesh.material!==solid && mesh.material!==tar) {
          mesh.material.map?.dispose();
          mesh.material.dispose();
        }
      }
    }
    for(let s=from;s<=to;s+=100) if (!chunks.has(s)) build(s);
  };
}
