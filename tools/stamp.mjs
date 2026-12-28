// Gives every file a version tag, so browsers never mix old and new files.
// Run it after ANY change to src/ or assets/:  node tools/stamp.mjs
// With --check it only reports whether the tag is up to date.
import fs from 'node:fs';
import { createHash } from 'node:crypto';
const root = new URL('../', import.meta.url).pathname, src = fs.readdirSync(root + 'src').sort(), h = createHash('sha256');
for (const f of src.map(f => 'src/' + f).concat(fs.readdirSync(root + 'assets').sort().map(f => 'assets/' + f))) h.update(f).update(fs.readFileSync(root + f));
const v = h.digest('hex').slice(0, 8), imports = { three: './lib/three.module.min.js' }; for (const f of src) imports['./src/' + f] = `./src/${f}?v=${v}`;
const old = fs.readFileSync(root + 'index.html', 'utf8'), now = old.replace(/<script type="importmap">.*?<\/script>/s, `<script type="importmap">${JSON.stringify({ imports })}</script>`).replace(/src="\.\/src\/main\.js[^"]*"/, `src="./src/main.js?v=${v}"`).replace(/(<span id="ver">)[^<]*/, `$1Version ${v}`);
if (process.argv[2] === '--check') { console.log(old === now ? 'ok  version tag is up to date ' + v : 'BAD run node tools/stamp.mjs'); process.exit(old === now ? 0 : 1); }
fs.writeFileSync(root + 'index.html', now); console.log('version', v);
