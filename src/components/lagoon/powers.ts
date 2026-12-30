import * as T from 'three';
import type { LagoonFrame } from './arena3d';

// All motion is a function of the recorded frame. Replays, skip and late
// spectator packets can seek directly without simulating a particle system.
export function powerEffects(scene: T.Scene) {
  const pool = new T.InstancedMesh(
    new T.IcosahedronGeometry(1, 0),
    new T.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending }),
    64,
  );
  pool.frustumCulled = false;
  pool.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const halo = new T.Mesh(
    new T.SphereGeometry(1, 22, 12),
    new T.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending }),
  );
  const arcs = Array.from(
    { length: 3 },
    () =>
      new T.Mesh(
        new T.TorusGeometry(1, 0.026, 5, 46, Math.PI * 1.66),
        new T.MeshBasicMaterial({ transparent: true, depthWrite: false }),
      ),
  );
  const scratch = new T.Object3D(),
    color = new T.Color();
  scene.add(pool, halo, ...arcs);
  function mote(x: number, y: number, z: number, angle: number, width: number, length: number, ink: number) {
    scratch.position.set(x, y, z);
    scratch.scale.set(length, width, width);
    scratch.rotation.z = angle;
    scratch.updateMatrix();
    pool.setMatrixAt(pool.count, scratch.matrix);
    pool.setColorAt(pool.count++, color.setHex(ink));
  }
  return (state: LagoonFrame, reduced: boolean, angle: number) => {
    pool.count = 0;
    pool.visible = halo.visible = false;
    for (const arc of arcs) arc.visible = false;
    if (state.abilityFrame === undefined || !state.activation) return;
    const t = (state.frame - state.abilityFrame) / state.fps;
    const dive = state.aim.ammo === 'stone',
      burst = state.aim.ammo === 'bomb';
    const duration = burst ? 0.86 : 0.74;
    if (t < 0 || t >= duration) return;
    const p = t / duration,
      fade = 1 - p;
    const hit = burst ? state.events.find((e) => e.t === 'boom') : undefined;
    const origin = state.activation;
    const x = hit?.t === 'boom' ? hit.x : origin[1] / 100;
    const y = hit?.t === 'boom' ? hit.y : origin[2] / 100;
    const head = state.ball;
    const frontX = head ? head[1] / 100 : x,
      frontY = head ? head[2] / 100 : y;
    const hue = burst ? 0xff9626 : dive ? 0x49dff2 : 0xb0a2ff;
    halo.visible = burst || !!head;
    halo.material.color.setHex(hue);
    halo.material.opacity = fade * (reduced ? 0.12 : burst ? 0.54 : 0.24);
    halo.position.set(burst ? x : frontX, burst ? y : frontY, 0.1);
    halo.scale.setScalar(burst ? 1.1 + 5.2 * (1 - Math.pow(fade, 5)) : 1.62);
    if (reduced) return;
    // The pressure fronts stay at the power's trigger point and peel
    // apart, while the wake follows the actual change in velocity.
    arcs.forEach((arc, i) => {
      const age = p - i * 0.085;
      if (age < 0) return;
      arc.visible = true;
      arc.material.color.setHex(i === 1 ? 0xfffae2 : hue);
      arc.material.opacity = 0.9 * (1 - age) ** 2;
      const radius = burst ? 1 + 5.3 * (1 - (1 - age) ** 4) : 1.12 + age * 3;
      arc.scale.setScalar(radius);
      arc.position.set(x + (burst ? 0 : age * 3), y + (burst ? 0 : (dive ? -1 : 1) * age * 3.5), 0.2);
      arc.rotation.set(burst ? i * 0.64 : dive ? 0.76 : -0.76, burst ? i * 0.38 : 1.09, age * 5 + i * 2.1);
    });
    if (burst) {
      for (let i = 0; i < 58; i++) {
        const a = i * 2.4,
          size = 0.14 + (i % 7) * 0.024;
        const dist = (2 + 8 * (1 - fade ** 3)) * (0.45 + (i % 11) * 0.054);
        mote(
          x + Math.cos(a) * dist,
          y + Math.sin(a) * dist - 3 * p * p,
          Math.sin(7 * i) * dist * 0.4,
          a,
          size * fade,
          (0.45 + size * 2) * fade,
          i % 3 ? 0xff7824 : 0xffeda7,
        );
      }
    } else if (head) {
      const c = Math.cos(angle),
        s = Math.sin(angle);
      for (let i = 0; i < 44; i++) {
        const f = (i / 44 + p * 1.8) % 1;
        const back = f * (dive ? 8 : 6),
          r = dive ? 0.86 + f * 1.75 : 1.5 + 0.9 * Math.sin(f * Math.PI);
        const a = i * Math.PI + f * 8 + p * 7,
          offset = Math.cos(a) * r;
        mote(
          frontX - c * back - s * offset,
          frontY - s * back + c * offset,
          Math.sin(a) * r,
          angle + (dive ? 0 : 0.5 * Math.sin(a)),
          0.078 * (1 - f),
          (0.21 + f * 0.53) * (dive ? 1.72 : 1),
          i % 4 ? hue : 0xffffff,
        );
      }
    }
    if (pool.count) {
      pool.visible = true;
      pool.material.opacity = fade;
      pool.instanceMatrix.needsUpdate = true;
      pool.instanceColor!.needsUpdate = true;
    }
  };
}

export function rangefinder(scene: T.Scene) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  for (const [ink, width] of [
    ['#0b1c28', 11],
    ['#ffedac', 5],
  ] as const) {
    ctx.lineWidth = width;
    ctx.strokeStyle = ink;
    ctx.beginPath();
    ctx.arc(64, 64, 38, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const x = Math.cos((i * Math.PI) / 2),
        y = Math.sin((i * Math.PI) / 2);
      ctx.moveTo(64 + x * 24, 64 + y * 24);
      ctx.lineTo(64 + x * 60, 64 + y * 60);
    }
    ctx.stroke();
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const reticle = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, map }),
  );
  reticle.renderOrder = 10;
  scene.add(reticle);
  return (state: LagoonFrame, camera: T.PerspectiveCamera, height: number) => {
    reticle.visible = !!state.mark;
    if (!state.mark) return;
    reticle.position.set(state.mark.x, state.mark.y, 1.5);
    reticle.quaternion.copy(camera.quaternion);
    reticle.scale.setScalar(
      2 *
        Math.tan((camera.fov * Math.PI) / 360) *
        camera.position.distanceTo(reticle.position) *
        Math.min(0.085, 44 / height),
    );
  };
}
