import * as T from 'three';
import { TRACK, bend, type Car } from '@/lib/racing/engine';
import { createCourse, ROAD, station, texture } from './course';
import { makeVehicle } from './vehicles';
import { waterfront } from './paint';

const clamp = T.MathUtils.clamp;

function sky() {
  // Parallax panorama reused by the canvas fallback, cropped as the car yaws.
  return texture(3072, 864, c => {
    c.scale(864,864);
    waterfront(c,3072/864);
  });
}

function tyreDust(scene:T.Scene) {
  const fog = new T.MeshBasicMaterial({color:0xffc69c,transparent:true,opacity:.43,depthWrite:false});
  const dust = new T.InstancedMesh(new T.IcosahedronGeometry(.16),fog,32);
  dust.frustumCulled=false;
  scene.add(dust);
  const m=new T.Matrix4();
  return (me:Car, t:number) => {
    const gravel=Math.abs(me.x)>1;
    const amount=gravel?1:Math.max(me.slip-.24,me.braking ? .20 : 0);
    dust.visible=amount>.01 && me.speed>8;
    if(!dust.visible) return;
    fog.color.setHex(gravel?0xffbd84:0xe4ddfa);
    for(let i=0;i<dust.count;i++){
      const f=(t*3.8+i*.1837)%1;
      const r=(.23+f)*amount;
      const p=station(me.distance-1.55-f*4.5)
        .at(me.x*ROAD+(i%2?1:-1)*(.83+.55*f)-me.lateral*f*.73,.09+f*f*(.6+.4*Math.sin(i*7)));
      dust.setMatrixAt(i,m.makeScale(r,r,r*1.4).setPosition(p));
    }
    dust.instanceMatrix.needsUpdate=true;
  };
}

/** Rendering never mutates the physics, input stream or clock. */
export function createDriveView(canvas:HTMLCanvasElement, drivers:Car[],length=TRACK,showPads=true) {
  const renderer = new T.WebGLRenderer({canvas, antialias:true, powerPreference:'high-performance'});
  const scene = new T.Scene();
  const skyMap = sky();
  scene.background=skyMap;
  scene.fog=new T.Fog(0xf8a276,55,300);
  const camera=new T.PerspectiveCamera(52,2,.38,355);
  const ambient=new T.HemisphereLight(0xfff6fc,0xffb19b,1.85);
  const sun=new T.DirectionalLight(0xffceb0,2.15);
  sun.position.set(-24,19,-40);
  const rim=new T.DirectionalLight(0xd7ecff,1.32);
  rim.position.set(24,15,20);
  scene.add(ambient,sun,rim);
  const displayCourse=createCourse(scene,length,showPads);
  const smoke=tyreDust(scene);
  const shade=new T.MeshBasicMaterial({
    map:texture(96,96,c=>{
      const gradient=c.createRadialGradient(48,48,0,48,48,48);
      gradient.addColorStop(0,'#120d2eff');
      gradient.addColorStop(.62,'#140b27db');
      gradient.addColorStop(1,'#130d2600');
      c.fillStyle=gradient;
      c.fillRect(0,0,96,96);
    }),transparent:true,depthWrite:false,
  });
  const footprint=new T.PlaneGeometry(3.35,6.28);
  // Give overlapping non-contact racers their own opacity without changing
  // shared paint, tyres or the player's material.
  const markerGeo=new T.OctahedronGeometry(.21);
  const markerInk=new T.MeshBasicMaterial({color:0xf2aaff});
  const models=drivers.map(car=>{
    const model=makeVehicle(car.id);
    const contact=new T.Mesh(footprint,shade);
    contact.rotation.x=-Math.PI/2;
    contact.position.y=.012;
    model.group.add(contact);
    const translucent=new Map<T.Material,T.Material>();
    if(car.id) model.group.traverse(mesh=>{
      if(!(mesh instanceof T.Mesh)) return;
      const source=mesh.material as T.Material;
      if(!translucent.has(source)) {
        const copy=source.clone();
        copy.transparent=true;
        copy.forceSinglePass=true;
        translucent.set(source,copy);
      }
      mesh.material=translucent.get(source)!;
    });
    const marker=car.id===6?new T.Mesh(markerGeo,markerInk):null;
    if(marker) {
      marker.position.y=1.93;
      model.group.add(marker);
    }
    scene.add(model.group);
    return {...model,translucent,marker};
  });
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  let width=0,height=0,boost=0,previous=0;
  let lastPaint=0,slow=0,quality=1;
  function render(w:number,h:number,time:number,low:boolean) {
    // Downscale only the 3D layer on consistently slow devices. Keep
    // text, controls and the fixed simulation rate independent of the GPU.
    const now=performance.now(), interval=now-lastPaint;
    lastPaint=now;
    const resized=w!==width || h!==height;
    if (resized) { slow=0; quality=1; }
    else if (interval>50 && interval<500) slow++;
    else slow=Math.max(0,slow-1);
    const reduce=slow>=10 && quality>.7;
    if (reduce) { quality*=.8; slow=0; }
    if(resized || reduce){
      width=w; height=h;
      renderer.setPixelRatio(quality*Math.min(devicePixelRatio||1,1.6,1680/w,960/h));
      renderer.setSize(w,h,false);
      camera.aspect=w/h;
    }
    const me=drivers[0];
    displayCourse(me.distance);
    const dt=clamp(time-previous,0,.12);
    previous=time;
    boost+=((me.boost > 0 ? 1 : me.rush ? .75 : 0)-boost)*(1-Math.exp(-dt*8));
    const reduced=motion.matches;
    const pace=clamp(me.speed/65,0,1);
    for(let i=0;i<models.length;i++){
      const {group,update,translucent,marker}=models[i];
      const car=drivers[i];
      // Finished drivers roll through the arch rather than parking on the line.
      const coast=car.finish===null ? 0 : Math.max(0,time-car.finish/1000)*car.speed;
      const distance=car.distance+coast;
      const delta=distance-me.distance;
      group.visible=i===0 ? !low : delta> (low?1:-4.8) && delta<240 && coast<90;
      if(!group.visible) continue;
      if(i) {
        const separation=Math.max(Math.abs(delta)/4.7,Math.abs(car.x-me.x)*ROAD/2.45);
        const fade=clamp((separation-.15)/.85,.09,1)*clamp(1+delta/4.8,0,1)*clamp((90-coast)/40,0,1);
        for(const [source,copy] of translucent) copy.opacity=source.opacity*fade;
        if(marker) marker.rotation.y=time*2;
      }
      const point=station(distance);
      const sideSlip=clamp(car.lateral*.076+car.steer*.052,-.2,.2);
      group.position.copy(point.at(car.x*ROAD,.016));
      group.rotation.set(point.pitch,-point.yaw-sideSlip,0,'YXZ');
      update(distance,car.steer,car.braking,car.boost>0 || !!car.rush,time);
    }
    smoke(me,time);
    // Let the player move across the frame a little while steering. The camera
    // stays inside the barriers, looks into the next turn and widens on boost.
    const course=station(me.distance);
    const x=me.x*ROAD;
    const view=station(me.distance+(low?1.2:-7.5));
    // The outer gravel lane extends beyond the steering buttons on
    // small displays. Follow more closely at the shoulder while keeping
    // the camera inside the guardrail and leaving the centre view alone.
    const shoulder=T.MathUtils.smoothstep(Math.abs(me.x),.72,1.32);
    const behind=low?x:clamp(x*(.87+.065*shoulder)-(reduced?0:me.lateral*.24),-10.05,10.05);
    camera.position.copy(view.at(behind,low?1.17:3.06+(reduced?0:pace*.12)));
    const look=station(me.distance+19);
    camera.lookAt(look.at(x*(low ? .94 : .75)+bend(me.distance+33)*.53,.07));
    if(!reduced) camera.rotateZ(-me.steer*.012*pace);
    camera.fov=(low ? 63 : 51) + (reduced?0:pace*3.6+boost*5.4) + Math.max(0,1.65-camera.aspect)*10;
    camera.updateProjectionMatrix();
    const portion=Math.min(1,camera.aspect*864/3072);
    skyMap.repeat.set(portion,1);
    skyMap.offset.set(clamp(.528-portion*.5+course.yaw*.14,0,1-portion),0);
    renderer.render(scene,camera);
  }

  function dispose() {
    const materials=new Set<T.Material>(),geometry=new Set<T.BufferGeometry>();
    scene.traverse(child=>{
      if(!(child instanceof T.Mesh)) return;
      if(child instanceof T.InstancedMesh) child.dispose();
      geometry.add(child.geometry);
      for(const m of [child.material].flat()) materials.add(m);
    });
    skyMap.dispose();
    markerGeo.dispose();
    markerInk.dispose();
    materials.forEach(m=>{
      if('map' in m && m.map instanceof T.Texture) m.map.dispose();
      m.dispose();
    });
    geometry.forEach(g=>g.dispose());
    renderer.dispose();
    if (!canvas.isConnected) renderer.forceContextLoss();
  }
  return {render,dispose};
}
