// The Windows engine: Wine (Gcenx's macOS builds) plus two graphics add-ons.
//   wine        stock Wine. Graphics through wined3d (OpenGL). Works with old DX9 and older games.
//   wine-dxmt   an APFS copy-on-write clone of wine with DXMT built in (DirectX 10/11 straight to Metal).
//   dxvk        DXVK-macOS dlls (DirectX 10/11 to Vulkan, MoltenVK to Metal), dropped into a bottle when picked.
// Everything lives in ~/Library/Application Support/DropExe/engine. Nothing is installed system-wide.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { spawn, execFile } = require('child_process');
const { promisify } = require('util');
const run = promisify(execFile);

const SOURCES = {
  wine: { version: '11.21', url: 'https://github.com/Gcenx/macOS_Wine_builds/releases/download/11.21/wine-staging-11.21-macos-x64.tar.xz', size: 218,
    // Gcenx renamed the asset in Dec 2026 (osx64 -> macos-x64); keep the old name as a fallback.
    alt: ['https://github.com/Gcenx/macOS_Wine_builds/releases/download/11.21/wine-staging-11.21-osx64.tar.xz'] },
  dxmt: { version: '0.80', url: 'https://github.com/3Shain/dxmt/releases/download/v0.80/dxmt-v0.80-builtin.tar.gz', size: 17 },
  dxvk: { version: '1.10.3', url: 'https://github.com/Gcenx/DXVK-macOS/releases/download/v1.10.3-20230507-repack/dxvk-macOS-async-v1.10.3-20230507-repack.tar.gz', size: 2 },
};
// Steam's own window (a web view) stays black on Wine 11 on macOS, and draws on Sikarugir's Wine 10.
// So Steam's drive runs on Wine 10. It's downloaded only when someone adds Steam.
const WINE10 = {
  version: '10.0_8',
  engine: { url: 'https://github.com/Sikarugir-App/Engines/releases/download/v1.0/WS12WineSikarugir10.0_8.tar.xz', size: 159 },
  // Sikarugir swaps the Template file in place (1.0.11 became 1.0.30), so older names stay as backups.
  frameworks: { url: 'https://github.com/Sikarugir-App/Template/releases/download/v1.0/Template-1.0.30.tar.xz', size: 90,
    alt: ['https://github.com/Sikarugir-App/Template/releases/download/v1.0/Template-1.0.11.tar.xz'] },
};
// Apple's Game Porting Toolkit (D3DMetal: DirectX 11 and 12 straight to Metal), as Gcenx's ready-made Wine build.
// Apple's licence allows free, non-commercial sharing, so it's fetched only after the user accepts it in DropExe.
const GPTK = {
  version: '3.0-3',
  url: 'https://github.com/Gcenx/game-porting-toolkit/releases/download/Game-Porting-Toolkit-3.0-3/game-porting-toolkit-3.0-3.tar.xz',
  size: 228,
  licence: 'https://github.com/user-attachments/files/23971305/License.pdf',
};
const ENGINE_VERSION = `wine-${SOURCES.wine.version}+dxmt-${SOURCES.dxmt.version}+dxvk-${SOURCES.dxvk.version}`;

let ROOT = null;
const dirs = () => ({
  root: ROOT,
  engine: path.join(ROOT, 'engine'),
  wine: path.join(ROOT, 'engine', 'wine'),
  wineDxmt: path.join(ROOT, 'engine', 'wine-dxmt'),
  dxvk: path.join(ROOT, 'engine', 'dxvk'),
  wine10: path.join(ROOT, 'engine', 'wine10'),
  frameworks: path.join(ROOT, 'engine', 'frameworks'),
  gptk: path.join(ROOT, 'engine', 'gptk'),
  bottles: path.join(ROOT, 'bottles'),
  downloads: path.join(ROOT, 'downloads'),
  logs: path.join(ROOT, 'logs'),
});
function init(root) {
  ROOT = root;
  for (const d of Object.values(dirs())) fs.mkdirSync(d, { recursive: true });
}

const exists = (p) => fs.promises.access(p).then(() => true, () => false);
const stampFile = () => path.join(dirs().engine, 'version.txt');

async function status() {
  const ok = (await exists(stampFile())) && (await fsp.readFile(stampFile(), 'utf8')).trim() === ENGINE_VERSION;
  const rosetta = await hasRosetta();
  return { installed: ok, version: ENGINE_VERSION, rosetta, sizeMB: SOURCES.wine.size + SOURCES.dxmt.size + SOURCES.dxvk.size };
}

async function hasRosetta() {
  if (process.arch !== 'arm64') return true;
  try { await run('/usr/bin/arch', ['-x86_64', '/usr/bin/true']); return true; } catch { return false; }
}
// Rosetta needs the user's admin OK, so we open Apple's own installer prompt.
function installRosetta() {
  return new Promise((resolve) => {
    const p = spawn('/usr/sbin/softwareupdate', ['--install-rosetta', '--agree-to-license']);
    p.on('exit', (c) => resolve(c === 0));
    p.on('error', () => resolve(false));
  });
}

const { download, downloadAny } = require('./net');

async function cleanDownloads() {
  for (const k of Object.keys(SOURCES)) await fsp.rm(path.join(dirs().downloads, path.basename(SOURCES[k].url)), { force: true });
  throw new Error("The engine download couldn't be unpacked.");
}

// Set up the whole engine. onStep({ step, progress }) drives the first-run screen.
async function install(onStep) {
  const d = dirs();
  if (!(await hasRosetta())) {
    onStep({ step: 'rosetta', progress: 0 });
    if (!(await installRosetta())) throw new Error('Rosetta 2 is needed. Open Terminal and run: softwareupdate --install-rosetta');
  }
  const parts = [['wine', 0.85], ['dxmt', 0.1], ['dxvk', 0.05]];
  let base = 0;
  for (const [k, w] of parts) {
    const file = path.join(d.downloads, path.basename(SOURCES[k].url));
    if (!(await exists(file))) await downloadAny([SOURCES[k].url, ...(SOURCES[k].alt || [])], file, (f) => onStep({ step: 'download', part: k, progress: base + f * w }));
    base += w;
  }
  onStep({ step: 'unpack', progress: 1 });
  // Wine: the archive holds "Wine Staging.app"; we only need its Resources/wine folder.
  const tmp = path.join(d.engine, 'tmp');
  await fsp.rm(tmp, { recursive: true, force: true });
  await fsp.mkdir(tmp, { recursive: true });
  // A damaged download must not be reused by the next try.
  await run('/usr/bin/tar', ['xf', path.join(d.downloads, path.basename(SOURCES.wine.url)), '-C', tmp]).catch((e) => cleanDownloads(e));
  const app = (await fsp.readdir(tmp)).find((n) => n.endsWith('.app'));
  await fsp.rm(d.wine, { recursive: true, force: true });
  await fsp.rename(path.join(tmp, app, 'Contents', 'Resources', 'wine'), d.wine);
  // DXMT variant: a copy-on-write clone (costs no disk space on APFS) with DXMT's builtin dlls swapped in.
  await fsp.rm(d.wineDxmt, { recursive: true, force: true });
  await run('/bin/cp', ['-c', '-R', d.wine, d.wineDxmt]).catch(() => run('/bin/cp', ['-R', d.wine, d.wineDxmt]));
  await run('/usr/bin/tar', ['xzf', path.join(d.downloads, path.basename(SOURCES.dxmt.url)), '-C', tmp]).catch((e) => cleanDownloads(e));
  const dx = path.join(tmp, `v${SOURCES.dxmt.version}`);
  for (const arch of ['x86_64-windows', 'i386-windows', 'x86_64-unix']) {
    const src = path.join(dx, arch);
    if (!(await exists(src))) continue;
    for (const f of await fsp.readdir(src)) await fsp.copyFile(path.join(src, f), path.join(d.wineDxmt, 'lib', 'wine', arch, f));
  }
  // DXVK: kept aside, copied into a bottle only when that bottle uses it.
  await fsp.rm(d.dxvk, { recursive: true, force: true });
  await run('/usr/bin/tar', ['xzf', path.join(d.downloads, path.basename(SOURCES.dxvk.url)), '-C', tmp]).catch((e) => cleanDownloads(e));
  const dv = (await fsp.readdir(tmp)).find((n) => n.startsWith('dxvk'));
  await fsp.rename(path.join(tmp, dv), d.dxvk);
  await fsp.rm(tmp, { recursive: true, force: true });
  await fsp.writeFile(stampFile(), ENGINE_VERSION);
  // The downloads can go; a reinstall fetches them again.
  await fsp.rm(d.downloads, { recursive: true, force: true });
  await fsp.mkdir(d.downloads, { recursive: true });
  onStep({ step: 'done', progress: 1 });
}

const wine10Stamp = () => path.join(dirs().engine, 'wine10.txt');
const hasWine10 = async () => (await exists(wine10Stamp())) && (await fsp.readFile(wine10Stamp(), 'utf8')).trim() === WINE10.version;
async function ensureWine10(onProgress = () => {}) {
  if (await hasWine10()) return;
  const d = dirs();
  const eng = path.join(d.downloads, path.basename(WINE10.engine.url));
  const tpl = path.join(d.downloads, path.basename(WINE10.frameworks.url));
  if (!(await exists(eng))) await download(WINE10.engine.url, eng, (f) => onProgress(f * 0.65));
  if (!(await exists(tpl))) await downloadAny([WINE10.frameworks.url, ...WINE10.frameworks.alt], tpl, (f) => onProgress(0.65 + f * 0.3));
  const tmp = path.join(d.engine, 'tmp10');
  await fsp.rm(tmp, { recursive: true, force: true });
  await fsp.mkdir(tmp, { recursive: true });
  try {
    await run('/usr/bin/tar', ['xf', eng, '-C', tmp]);
    await run('/usr/bin/tar', ['xf', tpl, '-C', tmp]);
  } catch { await fsp.rm(eng, { force: true }); await fsp.rm(tpl, { force: true }); throw new Error("The engine download couldn't be unpacked. Try again."); }
  await fsp.rm(d.wine10, { recursive: true, force: true });
  await fsp.rm(d.frameworks, { recursive: true, force: true });
  await fsp.rename(path.join(tmp, 'wswine.bundle'), d.wine10);
  const app = (await fsp.readdir(tmp)).find((n) => n.endsWith('.app'));
  await fsp.rename(path.join(tmp, app, 'Contents', 'Frameworks'), d.frameworks);
  await fsp.rm(tmp, { recursive: true, force: true });
  await fsp.rm(eng, { force: true }); await fsp.rm(tpl, { force: true });
  await fsp.writeFile(wine10Stamp(), WINE10.version);
  onProgress(1);
}

const gptkStamp = () => path.join(dirs().engine, 'gptk.txt');
const hasGptk = async () => (await exists(gptkStamp())) && (await fsp.readFile(gptkStamp(), 'utf8')).trim() === GPTK.version;
const hasGptkSync = () => { try { return fs.readFileSync(gptkStamp(), 'utf8').trim() === GPTK.version; } catch { return false; } };
// Apple Silicon only: D3DMetal doesn't run on Intel Macs.
const gptkSupported = () => process.arch === 'arm64' || process.env.DROPEXE_FORCE_GPTK === '1';
async function ensureGptk(onProgress = () => {}) {
  if (await hasGptk()) return;
  if (!gptkSupported()) throw new Error("Apple's DirectX 12 engine needs a Mac with Apple silicon.");
  const d = dirs();
  const file = path.join(d.downloads, path.basename(GPTK.url));
  if (!(await exists(file))) await download(GPTK.url, file, (f) => onProgress(f * 0.9));
  const tmp = path.join(d.engine, 'tmp-gptk');
  await fsp.rm(tmp, { recursive: true, force: true });
  await fsp.mkdir(tmp, { recursive: true });
  try { await run('/usr/bin/tar', ['xf', file, '-C', tmp]); } catch { await fsp.rm(file, { force: true }); throw new Error("Apple's engine download couldn't be unpacked. Try again."); }
  const app = (await fsp.readdir(tmp)).find((n) => n.endsWith('.app'));
  if (!app) throw new Error("Apple's engine download looks broken. Try again.");
  await fsp.rm(d.gptk, { recursive: true, force: true });
  await fsp.rename(path.join(tmp, app, 'Contents', 'Resources', 'wine'), d.gptk);
  await fsp.rm(tmp, { recursive: true, force: true });
  await fsp.rm(file, { force: true });
  await fsp.writeFile(gptkStamp(), GPTK.version);
  onProgress(1);
}

// ------------------------------------------------------------------ bottles
// A bottle is one Windows "C: drive". Each store gets its own, so a fix for one never breaks another.
const bottlePath = (id) => path.join(dirs().bottles, id);

// Which engine a bottle was made with ('wine11' or 'wine10'). A bottle can't move between them.
const engineOf = (bottleId) => { try { return fs.readFileSync(path.join(bottlePath(bottleId), '.dropexe-engine'), 'utf8').trim(); } catch { return 'wine11'; } };

// Graphics modes the "Make it run" button can try, best first.
const GRAPHICS = ['dxmt', 'dxvk', 'wined3d', 'd3dmetal'];

function envFor(bottleId, fix = {}) {
  const g = fix.graphics || 'dxmt';
  const env = {
    ...process.env,
    WINEPREFIX: bottlePath(bottleId),
    WINEDEBUG: fix.debug ? 'err+all,warn+module' : '-all',
    WINEESYNC: fix.noSync ? '0' : '1',
    WINEMSYNC: fix.noSync ? '0' : '1',
    MVK_CONFIG_LOG_LEVEL: '0',
    // DXMT/DXVK need these to pick up our dlls instead of Wine's.
    WINEDLLOVERRIDES: g === 'dxvk' ? 'd3d11,d3d10core,dxgi=n,b' : 'd3d11,d3d10core,dxgi=b',
  };
  if (fix.overrides) env.WINEDLLOVERRIDES += ';' + fix.overrides;
  if (engineOf(bottleId) === 'wine10') {
    const f = dirs().frameworks;
    env.DYLD_FALLBACK_LIBRARY_PATH = `${f}:${f}/GStreamer.framework/Versions/1.0/lib`;
    env.DYLD_FALLBACK_FRAMEWORK_PATH = f;
    env.GST_PLUGIN_PATH = `${f}/GStreamer.framework/Versions/1.0/lib/gstreamer-1.0`;
    // Steam's web view needs fast sync off (it's what Highball found too).
    env.WINEESYNC = '0'; env.WINEMSYNC = '0';
    if (g !== 'dxvk') env.WINEDLLOVERRIDES = env.WINEDLLOVERRIDES.replace('d3d11,d3d10core,dxgi=b', '');
  }
  if (usesGptk(bottleId, fix)) {
    // Apple's engine: its own d3d11/d3d12/dxgi are D3DMetal. Nothing of ours may override them.
    env.WINEDLLOVERRIDES = fix.overrides || '';
    env.WINEESYNC = fix.noSync ? '0' : '1'; env.WINEMSYNC = fix.noSync ? '0' : '1';
    env.D3DM_SUPPORT_DXR = '1'; // ray tracing where the Mac supports it (M3 and later)
    env.ROSETTA_ADVERTISE_AVX = '1'; // newer games refuse to start without AVX
    return env;
  }
  if (g === 'dxmt') env.DXMT_LOG_LEVEL = 'none';
  if (g === 'dxvk') { env.DXVK_ASYNC = '1'; env.DXVK_LOG_LEVEL = 'none'; }
  return env;
}
// A bottle made on Apple's engine ('gptk') always runs on it; elsewhere D3DMetal is picked per game.
const usesGptk = (bottleId, fix = {}) => engineOf(bottleId) === 'gptk' || (engineOf(bottleId) === 'wine11' && fix.graphics === 'd3dmetal');
const engineDir = (bottleId, fix = {}) => (usesGptk(bottleId, fix) ? dirs().gptk : engineOf(bottleId) === 'wine10' ? dirs().wine10 : (fix.graphics || 'dxmt') === 'dxmt' ? dirs().wineDxmt : dirs().wine);
const wineBin = (bottleId, fix) => { const b = path.join(engineDir(bottleId, fix), 'bin'); return fs.existsSync(path.join(b, 'wine')) ? path.join(b, 'wine') : path.join(b, 'wine64'); };
const wineserverBin = (bottleId, fix) => path.join(engineDir(bottleId, fix), 'bin', 'wineserver');

async function prepareGraphics(bottleId, fix) {
  if ((fix.graphics || 'dxmt') !== 'dxvk') return;
  const sys = path.join(bottlePath(bottleId), 'drive_c', 'windows');
  for (const [from, to] of [['x64', 'system32'], ['x32', 'syswow64']]) {
    const src = path.join(dirs().dxvk, from);
    if (!(await exists(src))) continue;
    for (const f of await fsp.readdir(src)) await fsp.copyFile(path.join(src, f), path.join(sys, to, f)).catch(() => {});
  }
}

async function ensureBottle(id, onLog = () => {}, engine = 'wine11') {
  const p = bottlePath(id);
  if (await exists(path.join(p, 'system.reg'))) {
    if (engineOf(id) === engine) return p;
    // Made with the other engine (e.g. a Steam drive from before Wine 10): keep it aside, start fresh.
    const old = `${p}-old-${Date.now()}`;
    await fsp.rename(p, old);
    // Off to the Trash (not deleted), so it doesn't quietly keep gigabytes.
    try { await require('electron').shell.trashItem(old); } catch { /* stays next to the new one */ }
  }
  await fsp.mkdir(p, { recursive: true });
  await fsp.writeFile(path.join(p, '.dropexe-engine'), engine);
  await runWine(id, ['wineboot', '-i'], {}, onLog).done;
  // A Windows 10 look and the Mac's own fonts smoothing.
  await runWine(id, ['reg', 'add', 'HKCU\\Software\\Wine\\X11 Driver', '/v', 'UseTakeFocus', '/d', 'N', '/f'], {}, onLog).done;
  return p;
}

// The first time a drive runs on Apple's engine, Wine converts it (about a minute). Do that before the game
// starts, so "Make it run" never mistakes it for a game that didn't open.
async function readyForGptk(bottleId, onLog = () => {}, onProgress = () => {}) {
  const mark = path.join(bottlePath(bottleId), '.dropexe-gptk');
  if (await exists(mark)) return;
  onProgress(0.1);
  await switchEngine(bottleId, { graphics: 'd3dmetal' });
  await runWine(bottleId, ['wineboot', '-u'], { graphics: 'd3dmetal' }, onLog).done;
  await fsp.writeFile(mark, GPTK.version);
  onProgress(1);
}

// Two Wine engines can't share a drive at the same time: their background servers clash ("version mismatch").
// (wine and wine-dxmt are the same Wine version, so those two can share.)
// So when a drive moves to another engine, the old engine's server is shut down first and waited for.
const liveEngine = new Map(); // bottle -> engine folder whose wineserver may be running
const family = (dir) => (dir === dirs().wineDxmt ? dirs().wine : dir);
const otherEngineRunning = (dir) => new Promise((resolve) => execFile('/bin/ps', ['-axo', 'command='], { maxBuffer: 8 * 1024 * 1024 }, (err, out) => {
  const others = [dirs().wine, dirs().wineDxmt, dirs().wine10, dirs().gptk].filter((d) => family(d) !== family(dir));
  resolve(!!err || out.split('\n').some((l) => others.some((d) => l.startsWith(d + '/'))));
}));
const sameFamily = (bottleId, a, b) => family(engineDir(bottleId, a)) === family(engineDir(bottleId, b));
async function switchEngine(bottleId, fix = {}) {
  const dir = engineDir(bottleId, fix), prev = liveEngine.get(bottleId);
  if (prev && family(prev) === family(dir)) return;
  // Unknown, but nothing from another engine is running: leave any open game alone.
  if (!prev && !(await otherEngineRunning(dir))) { liveEngine.set(bottleId, dir); return; }
  // Unknown (e.g. DropExe just restarted): stop every other engine's server on this drive, to be sure.
  const others = prev ? [prev] : [dirs().wine, dirs().wineDxmt, dirs().wine10, dirs().gptk].filter((d) => d !== dir);
  const env = { ...process.env, WINEPREFIX: bottlePath(bottleId) };
  for (const d of others) {
    const server = path.join(d, 'bin', 'wineserver');
    if (!fs.existsSync(server)) continue;
    await new Promise((r) => { const p = spawn(server, ['-k'], { env }); p.on('exit', r); p.on('error', r); });
    await new Promise((r) => { const p = spawn(server, ['-w'], { env }); p.on('exit', r); p.on('error', r); setTimeout(r, 15000); });
  }
  liveEngine.set(bottleId, dir);
}

// Start a Windows program. Returns { proc, done: Promise<{code, ms}> }.
function runWine(bottleId, args, fix = {}, onLog = () => {}, opts = {}) {
  const started = Date.now();
  const dir = engineDir(bottleId, fix);
  if (liveEngine.has(bottleId) && family(liveEngine.get(bottleId)) !== family(dir)) onLog(`[DropExe] warning: ${path.basename(dir)} started while ${path.basename(liveEngine.get(bottleId))} may still run on this drive\n`);
  liveEngine.set(bottleId, dir);
  const proc = spawn(wineBin(bottleId, fix), args, { env: envFor(bottleId, fix), cwd: opts.cwd || bottlePath(bottleId), detached: !!opts.detached });
  const log = (b) => onLog(b.toString());
  proc.stdout.on('data', log);
  proc.stderr.on('data', log);
  const done = new Promise((resolve) => {
    proc.on('exit', (code) => resolve({ code, ms: Date.now() - started }));
    proc.on('error', (e) => { onLog(String(e)); resolve({ code: -1, ms: Date.now() - started }); });
  });
  return { proc, done };
}

// Stop everything running in a bottle.
function killBottle(bottleId) {
  liveEngine.delete(bottleId);
  return new Promise((resolve) => {
    const env = envFor(bottleId);
    let n = 0;
    const bins = [wineserverBin(bottleId, { graphics: 'dxmt' }), wineserverBin(bottleId, { graphics: 'wined3d' })];
    if (hasGptkSync()) bins.push(path.join(dirs().gptk, 'bin', 'wineserver'));
    for (const bin of bins) {
      const p = spawn(bin, ['-k'], { env });
      p.on('exit', () => { if (++n === bins.length) resolve(); });
      p.on('error', () => { if (++n === bins.length) resolve(); });
    }
  });
}

// "C:\Program Files\X\y.exe" <-> /…/drive_c/Program Files/X/y.exe
function toUnix(bottleId, winPath) {
  const m = /^([a-zA-Z]):\\(.*)$/.exec(winPath);
  if (!m) return winPath;
  if (m[1].toUpperCase() === 'Z') return '/' + m[2].split('\\').join('/');
  return path.join(bottlePath(bottleId), 'drive_c', ...m[2].split('\\'));
}
function toWin(bottleId, unixPath) {
  const c = path.join(bottlePath(bottleId), 'drive_c');
  if (unixPath.startsWith(c)) return 'C:' + unixPath.slice(c.length).split(path.sep).join('\\');
  return 'Z:' + unixPath.split(path.sep).join('\\');
}

module.exports = { init, dirs, status, install, ensureWine10, hasWine10, ensureGptk, readyForGptk, switchEngine, sameFamily, hasGptk, hasGptkSync, gptkSupported, GPTK, engineOf, ensureBottle, runWine, killBottle, prepareGraphics, bottlePath, toUnix, toWin, GRAPHICS, exists, hasRosetta, ENGINE_VERSION };
