// Rebuilds sw.js SHELL from what index.html loads plus fonts and icons, and sets the cache name. Run after edits.
const fs = require('node:fs'), path = require('node:path'), root = path.resolve(__dirname, '..');
const CACHE = process.argv[2] || 'rec-calories-shell-v13g';
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const refs = [...html.matchAll(/(?:src|href)="\.\/([^"#?]+)"/g)].map(m => './' + m[1]);
const dirFiles = d => fs.existsSync(path.join(root, d)) ? fs.readdirSync(path.join(root, d)).filter(f => !f.startsWith('.')).map(f => `./${d}/${f}`) : [];
const extra = ['./', './index.html', './vendor/zxing-browser.min.js', './vendor/ZXING-LICENSE', './vendor/README.md', ...dirFiles('fonts'), ...['icon.svg', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'mark.svg', 'dreamnalot-mark.png', 'dreamnalot-mark.svg'].map(f => './icons/' + f).filter(f => fs.existsSync(path.join(root, f)))];
const list = [...new Set([...extra, ...refs])].filter(f => f === './' || fs.existsSync(path.join(root, f)));
let sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
sw = sw.replace(/const CACHE = '[^']+';/, `const CACHE = '${CACHE}';`).replace(/^const SHELL = .+;$/m, 'const SHELL = ' + JSON.stringify(list).replace(/"/g, "'").replace(/','/g, "', '") + ';');
fs.writeFileSync(path.join(root, 'sw.js'), sw);
let app = fs.readFileSync(path.join(root, 'app12.js'), 'utf8').replace(/SHELL = 'rec-calories-shell-[^']+'/, `SHELL = '${CACHE}'`);
fs.writeFileSync(path.join(root, 'app12.js'), app);
console.log(CACHE, list.length, 'files'); const missing = refs.filter(f => !fs.existsSync(path.join(root, f))); if (missing.length) console.log('MISSING', missing);
