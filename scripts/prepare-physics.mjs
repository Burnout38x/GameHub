// Planck captures its trig functions at module initialization. Give each
// ruleset its own copy of that state without patching Math or node_modules.
// Keep the installed package's MIT notice and ship the engine code only once.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const source = readFileSync(require.resolve('planck/dist/planck.mjs'), 'utf8');
const boundary = source.lastIndexOf('\nexport {');
if (boundary < 0 || !source.includes('Math.sin') || !source.includes('Math.cos')) {
  throw new Error('Review the Planck distribution before upgrading the physics engine.');
}
const engine = source.slice(0,boundary).replace(/\bMath\.(sin|cos|atan2)\b/g, 'trig.$1');
const out = new URL('../build/', import.meta.url);
mkdirSync(out, { recursive: true });
writeFileSync(new URL('planck-engine.mjs',out), `export function createPhysics(trig) {
${engine}
return { Box: BoxShape, Chain: ChainShape, Circle: CircleShape, Polygon: PolygonShape, Vec2, World, WorldManifold };
}
`);
writeFileSync(new URL('planck-engine.d.mts',out), `export function createPhysics(trig: Pick<Math,'sin'|'cos'|'atan2'>):
  Pick<typeof import('planck'),'Box'|'Chain'|'Circle'|'Polygon'|'Vec2'|'World'|'WorldManifold'>;
`);
