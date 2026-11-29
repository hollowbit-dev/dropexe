// Regression tests with throwaway data (no engine needed): node test/bugs.mjs <empty folder>
import { _electron as electron } from 'playwright';
import fs from 'fs'; import http from 'http'; import path from 'path'; import { execFileSync } from 'child_process';
const ud = path.resolve(process.argv[2]), home = path.join(ud, 'home');
if (fs.existsSync(ud) && fs.readdirSync(ud).length) { console.error('Give an empty folder.'); process.exit(1); }
fs.mkdirSync(home, { recursive: true });
let bad = 0; const check = (n, ok, extra = '') => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', n, extra); };
const steam = path.join(ud, 'bottles/steam/drive_c/Program Files (x86)/Steam/steamapps'); fs.mkdirSync(steam, { recursive: true });
const acf = (id, name) => fs.writeFileSync(path.join(steam, `appmanifest_${id}.acf`), `"AppState"\n{\n "appid" "${id}"\n "name" "${name}"\n "StateFlags" "4"\n "installdir" "${name}"\n}`);
acf(901, 'One'); acf(902, 'Two');
const none = { cover: '/dev/null', hero: '/dev/null', logo: '/dev/null', icon: '/dev/null' };
const prog = (id, bottle, exe) => ({ id, kind: 'game', source: 'drop', name: 'Same Name', bottle, exe, args: [], fix: {}, art: none });
fs.writeFileSync(path.join(ud, 'library.json'), JSON.stringify([
  { id: 'store-steam', kind: 'store', storeId: 'steam', name: 'Steam', bottle: 'steam', exe: 'C:\\s.exe', args: [], art: none, color: '#1b9cf2' },
  prog('app-a', 'apps', 'C:\\Program Files\\Foo\\a.exe'), prog('app-b', 'apps', 'C:\\users\\me\\AppData\\Local\\Programs\\Bar\\b.exe'),
  { id: 'epic-x', kind: 'game', source: 'epic', name: 'E', bottle: 'epic', exe: 'C:\\e.exe', args: [], art: none }]));
for (const d of ['bottles/apps/drive_c/users/me/AppData/Local/Programs/Bar', 'bottles/apps/drive_c/users/me/AppData/Local/Programs/Other']) fs.mkdirSync(path.join(ud, d), { recursive: true });
const app = await electron.launch({ args: ['.'], env: { ...process.env, HOME: home, DROPEXE_USERDATA: ud } });
const w = await app.firstWindow(); w.on('pageerror', (e) => check('no page errors', false, e.message)); await w.waitForTimeout(2500);
const dx = (m, ...a) => w.evaluate(([m, a]) => window.dx[m](...a), [m, a]);
const names = async () => (await dx('refresh')).map((i) => i.name);

await dx('refresh'); await dx('rename', 'steam-901', 'My Name');
check('a renamed Steam game keeps its name', (await names()).includes('My Name'));
fs.writeFileSync(path.join(steam, 'appmanifest_902.acf'), '');
check('a half-written manifest keeps its game', (await names()).includes('Two'));
acf(902, 'Two');
await dx('remove', 'steam-902', false);
check('a removed Steam game stays removed', !(await names()).includes('Two'));
const scan = await dx('scanGames');
check('Find my games lists it', scan.hidden.some((h) => h.id === 'steam-902'));
await dx('importGames', { hidden: scan.hidden });
check('and brings it back', (await names()).includes('Two'));
await dx('remove', 'steam-902', false); fs.rmSync(path.join(steam, 'appmanifest_902.acf')); await dx('refresh'); acf(902, 'Two');
check('reinstalling it brings it back', (await names()).includes('Two'));

const A = await dx('macApp', 'app-a'), B = await dx('macApp', 'app-b');
check('same-name games get separate Mac apps', A.path !== B.path && fs.existsSync(A.path) && fs.existsSync(B.path) && A.path.startsWith(home));
await dx('rename', 'app-a', 'New\nrm -rf nothing');
const apps = fs.readdirSync(path.dirname(A.path)).sort();
check('the Mac app follows a rename', apps.length === 2 && apps.some((n) => n.startsWith('New rm')), apps.join(', '));
check('the launcher stays three lines', apps.every((n) => fs.readFileSync(path.join(path.dirname(A.path), n, 'Contents/MacOS/launch'), 'utf8').trim().split('\n').length === 3));
check('Mac app plist is valid', apps.every((n) => { try { execFileSync('/usr/bin/plutil', ['-lint', path.join(path.dirname(A.path), n, 'Contents/Info.plist')]); return true; } catch { return false; } }));
const info = await dx('removeInfo', 'app-b');
check('removing one program never offers the whole Programs folder', /Bar folder/.test(info.what || ''), info.what);

// Rename in the window: a background refresh must not wipe what's being typed.
await w.evaluate(() => { document.querySelector('#setup').hidden = true; S.sel = 'app-b'; renderShelf(); renameInline(S.items.find((i) => i.id === 'app-b')); });
await w.keyboard.type('Typed'); await w.evaluate(() => renderShelf());
check('typing a name survives a refresh', (await w.textContent('#hero-title')) === 'Typed'); await w.keyboard.press('Enter'); await w.waitForTimeout(500);
check('and is saved', (await names()).includes('Typed'));

await w.evaluate(() => dx.remove('store-steam', false)); check('a removed store can be got again', !(await dx('state')).stores.find((s) => s.id === 'steam').added);
const fx = await dx('fix', 'gone'); check('Make it run on a missing game explains itself', !!fx.error);
await app.close();

// Downloads
const srv = http.createServer((q, r) => { r.setHeader('content-length', 100); if (q.url === '/ok') r.end(Buffer.alloc(100)); else { r.write(Buffer.alloc(40)); setTimeout(() => r.destroy(), 100); } }).listen(0);
const main = path.join(ud, 'dl.cjs');
fs.writeFileSync(main, `const {app}=require('electron');app.whenReady().then(async()=>{const {download}=require(${JSON.stringify(path.resolve('src/net.js'))});const o={};for(const k of ['ok','cut'])try{await download('http://127.0.0.1:${srv.address().port}/'+k,${JSON.stringify(ud)}+'/dl-'+k);o[k]='saved'}catch(e){o[k]=e.message}try{await download('http://127.0.0.1:${srv.address().port}/ok','/nonexistent/x');o.disk='saved'}catch(e){o.disk=e.message}require('fs').writeFileSync(${JSON.stringify(ud)}+'/dl.json',JSON.stringify(o));app.quit()})`);
const dl = await electron.launch({ args: [main] }).catch(() => null);
for (let i = 0; i < 60 && !fs.existsSync(path.join(ud, 'dl.json')); i++) await new Promise((r) => setTimeout(r, 1000));
const o = fs.existsSync(path.join(ud, 'dl.json')) ? JSON.parse(fs.readFileSync(path.join(ud, 'dl.json'))) : {};
check('a good download saves', o.ok === 'saved'); check('a cut-off download fails cleanly', /Couldn't/.test(o.cut || '') && !fs.existsSync(path.join(ud, 'dl-cut')), o.cut);
check('an unwritable disk fails cleanly', /Couldn't|space/.test(o.disk || ''), o.disk);
srv.close(); await dl?.close().catch(() => {});
console.log(bad ? `${bad} FAILED` : 'all passed'); process.exit(bad ? 1 : 0);
