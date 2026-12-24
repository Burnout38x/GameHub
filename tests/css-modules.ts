// Node's DOM tests exercise the controls. Next.js supplies the actual class
// names in the browser, where the responsive layouts are checked separately.
import { createRequire } from 'node:module';
const nodeRequire = createRequire(import.meta.url);
nodeRequire.extensions['.css'] = module => { module.exports = {}; };
