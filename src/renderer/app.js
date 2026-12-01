/* DropExe renderer: library shelf, stores, drop-to-add, Make it run. */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const S = { items: [], stores: [], steps: [], sel: null, tab: 'library', jobs: new Map(), fixing: null, engine: null, view: 'shelf', query: '', playing: new Set() };

const fileUrl = (p) => (!p ? '' : /^(https?:|stores\/)/.test(p) ? p : 'file://' + p.split('/').map(encodeURIComponent).join('/'));
const hue = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 360; };
function hslRgb(h, s, l) {
  s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
  return `${f(0)} ${f(8)} ${f(4)}`;
}
const hexRgb = (hex) => { const n = parseInt(hex.slice(1), 16); return `${n >> 16 & 255} ${n >> 8 & 255} ${n & 255}`; };
// Store logos ship with the app (taken from each store's own installer); anything else uses its exe's icon.
const STORE_LOGOS = new Set(['steam', 'epic', 'gog', 'battlenet', 'ubisoft', 'ea']);
const storeLogo = (id) => (STORE_LOGOS.has(id) ? `stores/${id}.png` : null);
const iconOf = (it) => it.art?.icon || (it.kind === 'store' ? storeLogo(it.storeId) : null);
const colorOf = (it) => (it.color ? hexRgb(it.color) : hslRgb(hue(it.name), 55, 52));

function toast(text, kind = '') {
  const t = $('#toast');
  t.textContent = text; t.className = 'toast ' + kind; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, kind === 'error' ? 7000 : 3500);
}

// ---------------------------------------------------------------- tint from cover art
// Average the cover's colours (skipping near-black/near-white) and use that as the window's tint.
const tintCache = new Map();
function tintFrom(img, key) {
  if (tintCache.has(key)) return tintCache.get(key);
  try {
    const c = document.createElement('canvas'); c.width = 24; c.height = 36;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, 0, 0, 24, 36);
    const d = x.getImageData(0, 0, 24, 36).data;
    let r = 0, g = 0, b = 0, n = 0, best = null, bestSat = 0;
    for (let i = 0; i < d.length; i += 4) {
      const R = d[i], G = d[i + 1], B = d[i + 2], mx = Math.max(R, G, B), mn = Math.min(R, G, B);
      if (mx < 40 || mn > 225) continue;
      const sat = (mx - mn) / mx;
      r += R; g += G; b += B; n++;
      if (sat * mx > bestSat) { bestSat = sat * mx; best = [R, G, B]; }
    }
    if (!n) return null;
    // Lean towards the most vivid pixel so the tint has some life.
    const mix = (a, v) => Math.round(a / n * 0.4 + v * 0.6);
    const rgb = best ? `${mix(r, best[0])} ${mix(g, best[1])} ${mix(b, best[2])}` : `${Math.round(r / n)} ${Math.round(g / n)} ${Math.round(b / n)}`;
    tintCache.set(key, rgb);
    return rgb;
  } catch { return null; }
}

// ---------------------------------------------------------------- backdrop
let bdFront = 'a';
function setBackdrop(url, mode = '') {
  const key = url + '|' + mode;
  const front = $(`.bd-${bdFront}`);
  if (front.dataset.key === key) return;
  const back = $(`.bd-${bdFront === 'a' ? 'b' : 'a'}`);
  back.dataset.key = key;
  back.className = `bd bd-${bdFront === 'a' ? 'b' : 'a'} ${mode}`;
  back.style.backgroundImage = url ? `url("${url}")` : 'none';
  void back.offsetWidth;
  back.classList.add('on'); front.classList.remove('on');
  bdFront = bdFront === 'a' ? 'b' : 'a';
}

// ---------------------------------------------------------------- library
function ordered() {
  // Played most recently first, then installed games, then the rest by name.
  const games = S.items.filter((i) => i.kind !== 'store').sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0)
    || (a.notInstalled ? 1 : 0) - (b.notInstalled ? 1 : 0) || a.name.localeCompare(b.name));
  const stores = S.items.filter((i) => i.kind === 'store');
  return [...games, ...stores];
}

// Search ignores capitals, accents and punctuation; every typed word has to be in the name.
const plain = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const words = (s) => plain(s).replace(/['’]/g, '').split(/[^\p{L}\p{N}+]+/u).filter(Boolean);
function matches(it) {
  const name = words(it.name).join(' '), tight = name.replace(/ /g, '');
  return words(S.query).every((w) => name.includes(w) || tight.includes(w));
}
const visible = () => ordered().filter(matches);

function setQuery(q, opts = {}) {
  S.query = q;
  if ($('#search').value !== q) $('#search').value = q;
  $('#search-clear').hidden = !q;
  if (opts.render !== false) applyFilter(true);
}

// Hides covers that don't match (instead of rebuilding them) so typing never flickers.
function applyFilter(scroll) {
  const list = visible(), ids = new Set(list.map((i) => i.id));
  const any = S.items.length > 0, none = any && !list.length;
  $$('#shelf .cover[data-id]').forEach((c) => { c.hidden = !ids.has(c.dataset.id); });
  $('#empty').hidden = any;
  $('#no-match').hidden = !none;
  if (none) $('#no-match-title').textContent = `Nothing called “${S.query.trim()}”`;
  $('#hero').hidden = !list.length;
  $('.shelf-wrap').hidden = !list.length;
  if (!none && !ids.has(S.sel)) S.sel = list[0]?.id || null;
  if (none) { $('#menu').hidden = true; setBackdrop('', 'none'); return; }
  if (S.sel) select(S.sel, !!scroll); else setBackdrop('');
}

function updateTools() { $('#lib-tools').hidden = S.tab !== 'library' || !S.items.length || !S.engine?.installed; }

function setView(v, save) {
  S.view = v === 'gallery' ? 'gallery' : 'shelf';
  document.body.classList.toggle('gallery', S.view === 'gallery');
  $$('.views button').forEach((b) => { const on = b.dataset.view === S.view; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  $('#shelf').scrollTo({ left: 0, top: 0 });
  if (S.sel) scrollShelfTo($(`.cover[data-id="${CSS.escape(S.sel)}"]`), 'instant');
  if (save) dx.setSettings({ libraryView: S.view });
}

function coverEl(it) {
  const b = document.createElement('button');
  b.className = 'cover'; b.dataset.id = it.id; b.setAttribute('role', 'option');
  b.setAttribute('aria-label', it.name); b.title = it.name;
  b.style.setProperty('--c', colorOf(it));
  if (it.art?.cover) {
    const img = new Image();
    img.src = fileUrl(it.art.cover); img.alt = ''; img.draggable = false; img.className = 'art';
    img.onload = () => { const t = tintFrom(img, it.id); if (t) { it._tint = t; if (S.sel === it.id) applyTint(it); } };
    b.append(img);
  } else {
    b.classList.add('iconic');
    const icon = iconOf(it);
    if (icon) {
      const img = new Image();
      img.src = fileUrl(icon); img.alt = ''; img.draggable = false; img.className = 'ico';
      img.onload = () => { if (img.naturalWidth < 64) img.classList.add('pixel'); const t = tintFrom(img, it.id); if (t) { it._tint = t; b.style.setProperty('--c', t); if (S.sel === it.id) applyTint(it); } };
      b.append(img);
    } else {
      const m = document.createElement('span'); m.className = 'mono'; m.textContent = it.name.trim()[0]?.toUpperCase() || '?'; b.append(m);
    }
    const n = document.createElement('span'); n.className = 'name'; n.textContent = it.name; b.append(n);
  }
  if (it.running || S.playing.has(it.id)) { const t = document.createElement('span'); t.className = 'tag live'; t.textContent = it.kind === 'store' ? 'Open' : 'Playing'; b.append(t); }
  else if (it.installing) { const t = document.createElement('span'); t.className = 'tag'; t.textContent = 'Installing in Steam'; b.append(t); }
  else if (it.notInstalled) { b.classList.add('dim'); const t = document.createElement('span'); t.className = 'tag'; t.textContent = 'Not installed'; b.append(t); }
  b.addEventListener('click', () => select(it.id, true));
  b.addEventListener('dblclick', () => playSel());
  return b;
}

function renderShelf(newId) {
  if (newId) setQuery('', { render: false }); // a game just added must be seen
  const shelf = $('#shelf');
  // The list is rebuilt on every library update: keep the keyboard where it was.
  const focused = document.activeElement?.closest?.('.cover')?.dataset.id;
  shelf.replaceChildren(...ordered().map(coverEl));
  if (newId) $(`.cover[data-id="${CSS.escape(newId)}"]`)?.classList.add('new');
  applyFilter(false);
  updateTools();
  if (newId) scrollShelfTo($(`.cover[data-id="${CSS.escape(newId)}"]`));
  if (focused) $(`.cover[data-id="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
}

function applyTint(it) {
  document.documentElement.style.setProperty('--tint', it._tint || tintCache.get(it.id) || colorOf(it));
}

const fmtTime = (ms) => { const m = Math.round(ms / 60000); return m < 60 ? `${m} min` : `${(m / 60).toFixed(m < 600 ? 1 : 0)} h`; };
const GRAPHICS = { dxmt: 'Metal graphics', dxvk: 'Vulkan graphics', wined3d: 'Classic graphics', d3dmetal: 'Apple D3DMetal' };

// Scroll only the shelf (scrollIntoView would also slide the whole page sideways).
function scrollShelfTo(c, behavior = 'smooth') {
  if (!c) return;
  const shelf = $('#shelf');
  if (S.view === 'gallery') {
    const edge = 28, top = c.offsetTop, end = top + c.offsetHeight;
    if (top - edge < shelf.scrollTop) shelf.scrollTo({ top: top - edge, behavior });
    else if (end + edge > shelf.scrollTop + shelf.clientHeight) shelf.scrollTo({ top: end + edge - shelf.clientHeight, behavior });
    return;
  }
  const pad = parseFloat(getComputedStyle(shelf).paddingLeft);
  const left = c.offsetLeft;
  if (left - pad < shelf.scrollLeft) shelf.scrollTo({ left: left - pad, behavior });
  else if (left + c.offsetWidth + pad > shelf.scrollLeft + shelf.clientWidth) shelf.scrollTo({ left: left + c.offsetWidth + pad - shelf.clientWidth, behavior });
}

function select(id, scroll) {
  const it = S.items.find((i) => i.id === id);
  if (!it) return;
  const changed = S.sel !== id;
  S.sel = id;
  $$('.cover').forEach((c) => { const on = c.dataset.id === id; c.classList.toggle('sel', on); c.setAttribute('aria-selected', on); });
  if (scroll) scrollShelfTo($(`.cover[data-id="${CSS.escape(id)}"]`));
  const title = $('#hero-title');
  const logo = $('#hero-logo');
  const logoUrl = it.art?.logo ? fileUrl(it.art.logo) : '';
  if (title.contentEditable !== 'plaintext-only' && (changed || title.textContent !== it.name)) {
    title.textContent = it.name;
    // Steam games show their real logo; the title stays for screen readers.
    title.classList.toggle('sr', !!logoUrl);
    logo.hidden = !logoUrl;
    if (logoUrl) { logo.src = logoUrl; logo.onerror = () => { logo.hidden = true; title.classList.remove('sr'); }; }
    const el = logoUrl ? logo : title;
    el.classList.remove('swap'); void el.offsetWidth; el.classList.add('swap');
  }
  const kind = it.kind === 'store' ? 'Game store' : it.source === 'steam-mac' ? 'Steam, Mac version' : it.source === 'steam' ? 'Steam, Windows version'
    : it.source === 'epic' ? 'Epic Games' : it.source === 'mac' ? 'Mac game' : 'Windows program';
  const kIcon = it.kind === 'store' ? iconOf(it) : /^steam/.test(it.source || '') ? storeLogo('steam') : null;
  $('#hero-kind-text').textContent = kind;
  $('#hero-kind-icon').hidden = !kIcon;
  if (kIcon) $('#hero-kind-icon').src = fileUrl(kIcon);
  $('#hero-kind').classList.toggle('has-icon', !!kIcon);
  const meta = [];
  if (it.playMs > 60000) meta.push(`Played ${fmtTime(it.playMs)}`);
  if (it.notInstalled) meta.push('Not installed');
  if (it.fix?.graphics && !it.mac) meta.push(GRAPHICS[it.fix.graphics]);
  if (it.fixedWith) meta.push('Fixed by Make it run');
  if (it.macApp) meta.push('In Launchpad');
  $('#hero-meta').replaceChildren(...meta.map((m) => { const li = document.createElement('li'); li.textContent = m; return li; }));
  const icon = iconOf(it);
  if (it.art?.hero || it.art?.cover) setBackdrop(fileUrl(it.art.hero || it.art.cover));
  else setBackdrop(icon ? fileUrl(icon) : '', 'icon');
  if (changed) { const c = $(`.cover[data-id="${CSS.escape(id)}"]`); c?.classList.remove('shine'); void c?.offsetWidth; c?.classList.add('shine'); }
  applyTint(it);
  updatePlay();
  const mac = $('#mac-btn');
  $('span', mac).textContent = it.macApp ? 'Show in Finder' : 'Add to Launchpad';
  // Mac games run natively: nothing to fix, and Steam already puts them in Launchpad.
  $('#fix-btn').hidden = !!it.mac || !!it.notInstalled;
  mac.hidden = !!it.mac;
}

function updatePlay() {
  const it = S.items.find((i) => i.id === S.sel);
  if (!it) return;
  const live = it.running || S.playing.has(it.id);
  const b = $('#play-btn');
  $('span', b).textContent = live ? 'Stop' : it.notInstalled ? 'Install' : it.kind === 'store' ? `Open ${it.name}` : 'Play';
  $('svg', b).innerHTML = live ? '<rect x="3.5" y="3.5" width="9" height="9" rx="1.5" fill="currentColor"/>'
    : it.notInstalled ? '<path d="M8 2v8m0 0L4.8 6.8M8 10l3.2-3.2M3 13.5h10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/>' : '<path d="M4 2.6v10.8a.8.8 0 0 0 1.2.7l8.6-5.4a.8.8 0 0 0 0-1.4L5.2 1.9A.8.8 0 0 0 4 2.6Z" fill="currentColor"/>';
  b.classList.toggle('playing', live);
  b.disabled = !!it.installing;
}

async function playSel() {
  const it = S.items.find((i) => i.id === S.sel);
  if (!it) return;
  if (it.running || S.playing.has(it.id)) { await dx.stop(it.id); S.playing.delete(it.id); updatePlay(); return; }
  const b = $('#play-btn');
  $('span', b).textContent = 'Starting…'; b.disabled = true;
  const r = await dx.play(it.id);
  b.disabled = false;
  if (r && r.ok === false) { toast(r.error, 'error'); updatePlay(); return; }
  if (r?.installing) { toast(it.mac ? `Steam is installing ${it.name}. It'll be ready to play here when it's done.` : `Windows Steam is installing ${it.name}. It'll show up ready here when it's done.`); updatePlay(); return; }
  setTimeout(updatePlay, 400);
}

// ---------------------------------------------------------------- stores
function renderStores() {
  const g = $('#stores-grid');
  g.replaceChildren(...S.stores.map((s) => {
    const el = document.createElement('div');
    el.className = 'store'; el.style.setProperty('--c', hexRgb(s.color));
    const busy = S.jobs.get(`store-${s.id}`);
    const inst = S.items.find((i) => i.id === `store-${s.id}`);
    const logo = inst?.art?.icon || storeLogo(s.id);
    el.innerHTML = `${logo ? '<img class="store-logo" alt="">' : '<span class="store-logo mono" aria-hidden="true"></span>'}<div><h2 class="store-name"></h2><p class="store-works ${s.broken ? 'no' : /click/i.test(s.works) ? 'meh' : 'good'}"></p></div><div class="store-row"></div>`;
    if (logo) $('.store-logo', el).src = fileUrl(logo); else $('.store-logo', el).textContent = s.name[0];
    $('.store-name', el).textContent = s.name;
    $('.store-works', el).textContent = s.works;
    const row = $('.store-row', el);
    const btn = document.createElement('button');
    if (s.added) { btn.className = 'btn glass'; btn.textContent = `Open ${s.name}`; btn.onclick = () => { S.sel = `store-${s.id}`; setQuery(''); switchTab('library'); select(S.sel, true); playSel(); }; }
    else if (busy) { btn.className = 'btn glass'; btn.disabled = true; btn.textContent = busy.text; }
    else if (s.broken) { btn.className = 'btn glass'; btn.disabled = true; btn.textContent = 'Not available yet'; btn.title = s.broken; const why = document.createElement('p'); why.className = 'store-why'; why.textContent = s.broken; row.before(why); }
    else { btn.className = 'btn primary'; btn.textContent = `Get ${s.name}`; btn.onclick = () => addStore(s.id); }
    row.append(btn);
    return el;
  }));
}

async function addStore(id) {
  const s = S.stores.find((x) => x.id === id);
  S.jobs.set(`store-${id}`, { text: 'Starting' });
  renderStores();
  const r = await dx.addStore(id);
  S.jobs.delete(`store-${id}`);
  if (r.ok) { s.added = true; toast(`${s.name} is ready. Sign in and install games; they appear in Library.`); setQuery('', { render: false }); S.sel = r.id; renderShelf(); }
  else toast(r.error || `Couldn't add ${s.name}.`, 'error');
  renderStores();
}

function switchTab(tab) {
  S.tab = tab;
  $$('.tab').forEach((t) => { const on = t.dataset.tab === tab; t.classList.toggle('on', on); t.setAttribute('aria-selected', on); });
  $('#library').hidden = tab !== 'library';
  $('#stores').hidden = tab !== 'stores';
  $('.foot').hidden = tab !== 'library';
  updateTools();
  if (tab === 'stores') { renderStores(); setBackdrop('', 'none'); }
  else applyFilter(false);
}

// ---------------------------------------------------------------- dropping files
let dragDepth = 0;
const dragFiles = (e) => [...(e.dataTransfer?.items || [])].filter((i) => i.kind === 'file');
function dragUi(on, bad) {
  document.body.classList.toggle('dragging', on);
  $('#dropzone').hidden = !on;
  $('#dropzone').classList.toggle('bad', !!bad);
  $('#slot-name').textContent = bad ? 'Only .exe and .msi' : 'Drop to add';
  $('#drop-text').textContent = bad ? 'DropExe runs Windows programs. Drop an .exe or an installer.' : 'Games, apps and installers. DropExe works out the rest.';
  let slot = $('.cover.slot');
  if (on && !slot) {
    if (S.tab !== 'library') switchTab('library');
    slot = document.createElement('div'); slot.className = 'cover slot'; slot.innerHTML = '<span>+</span>';
    $('#shelf').prepend(slot); $('#shelf').scrollTo({ left: 0, top: 0, behavior: 'smooth' });
    requestAnimationFrame(() => requestAnimationFrame(() => slot.classList.add('open')));
  }
  if (!on && slot) { slot.classList.remove('open'); setTimeout(() => slot.remove(), 350); }
}
window.addEventListener('dragenter', (e) => {
  if (!dragFiles(e).length || !S.engine?.installed) return;
  e.preventDefault();
  if (dragDepth++ === 0) dragUi(true);
});
window.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; dragUi(false); } });
window.addEventListener('drop', async (e) => {
  e.preventDefault();
  dragDepth = 0;
  const files = [...e.dataTransfer.files].map((f) => dx.pathFor(f)).filter(Boolean);
  const ok = files.filter((f) => /\.(exe|msi)$/i.test(f));
  if (!ok.length) { dragUi(true, true); setTimeout(() => dragUi(false), 1400); return; }
  dragUi(false);
  addFiles(ok);
});

async function addFiles(files) {
  switchTab('library');
  const results = await dx.drop(files);
  let last = null;
  for (const r of results) {
    if (!r.ok) toast(r.error, 'error');
    else if (r.choose) { await choose(r.choose); }
    else { last = r.id; if (r.existed) toast('That one is already in your library.'); }
  }
  if (last) { S.sel = last; await reload(last); }
}

function choose(list) {
  return new Promise((resolve) => {
    const box = $('#picks');
    box.replaceChildren(...list.map((c, i) => {
      const l = document.createElement('label'); l.className = 'pick';
      l.innerHTML = `<input type="checkbox"><span><b></b><small></small></span>`;
      $('input', l).checked = i === 0; $('input', l).dataset.i = i;
      $('b', l).textContent = c.name; $('small', l).textContent = `${c.exe}, ${(c.size / 1048576).toFixed(c.size > 1048576 * 10 ? 0 : 1)} MB`;
      return l;
    }));
    $('#pick-sheet').hidden = false;
    $('#pick-ok').onclick = async () => {
      const picks = $$('input:checked', box).map((x) => list[Number(x.dataset.i)]);
      $('#pick-sheet').hidden = true;
      const r = await dx.pick(picks);
      if (r[0]?.id) { S.sel = r[0].id; await reload(r[0].id); }
      resolve();
    };
    $('#pick-cancel').onclick = () => { $('#pick-sheet').hidden = true; resolve(); };
  });
}

// ---------------------------------------------------------------- remove (optionally moving files to the Trash)
const fmtBytes = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b >= 1e6 ? `${Math.round(b / 1e6)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);
async function openRemove(it) {
  $('#remove-title').textContent = `Remove ${it.name}?`;
  $('#remove-text').textContent = it.kind === 'store' ? `${it.name} leaves your library.` : it.mac ? 'It leaves DropExe. The game itself stays on your Mac.'
    : /^steam|epic/.test(it.source || '') ? `It leaves DropExe, and Find my games can bring it back. To delete the game itself, uninstall it in ${it.source === 'epic' ? 'Epic Games' : 'Steam'}.` : 'It leaves your library.';
  const row = $('#remove-files-row'); row.hidden = true; $('#remove-files').checked = false;
  $('#remove-sheet').hidden = false;
  $('#remove-cancel').focus();
  // Until this game's details are in, the button must not act (it would still belong to the last game).
  const ok = $('#remove-ok'); ok.disabled = true; ok.onclick = null;
  const mine = openRemove.n = (openRemove.n || 0) + 1;
  const info = await dx.removeInfo(it.id).catch(() => ({ canDelete: false }));
  if (mine !== openRemove.n) return; // another game's sheet was opened meanwhile
  ok.disabled = false;
  if (info.canDelete) {
    row.hidden = false;
    $('#remove-files-label').textContent = `Also move ${fmtBytes(info.bytes)} to the Trash`;
    $('#remove-files-sub').textContent = `That's ${info.what}. You can get it back from the Trash.`;
  }
  $('#remove-ok').onclick = async () => {
    $('#remove-sheet').hidden = true;
    const files = !row.hidden && $('#remove-files').checked;
    const r = await dx.remove(it.id, files);
    S.stores = (await dx.state()).stores; // a removed store can be got again
    if (S.tab === 'stores') renderStores();
    if (r.ok === false) toast(r.error, 'error');
    else toast(r.trashed ? `${it.name} removed, and ${fmtBytes(info.bytes)} moved to the Trash.` : `${it.name} removed.`);
  };
}
$('#remove-cancel').onclick = () => { $('#remove-sheet').hidden = true; };

// ---------------------------------------------------------------- controller check
// Standard Gamepad layout: buttons 0-16. Shows what macOS sees; Windows games get the same controller.
const PAD_BUTTONS = [['A', 0], ['B', 1], ['X', 2], ['Y', 3], ['LB', 4], ['RB', 5], ['LT', 6], ['RT', 7], ['View', 8], ['Menu', 9], ['L3', 10], ['R3', 11], ['Up', 12], ['Down', 13], ['Left', 14], ['Right', 15], ['Home', 16]];
let padLoop = 0;
function openPads() {
  $('#pad-sheet').hidden = false;
  const box = $('#pads');
  const tick = () => {
    const pads = [...navigator.getGamepads()].filter(Boolean);
    $('#pad-text').textContent = pads.length ? `${pads.length === 1 ? 'One controller' : `${pads.length} controllers`} connected. Press buttons and move the sticks to check them. Most Windows games will see ${pads.length === 1 ? 'it' : 'them'} too.`
      : 'No controller yet. Connect one with Bluetooth or a cable, then press any button on it. (macOS only shows a controller after its first button press.)';
    if (box.childElementCount !== pads.length || [...box.children].some((c, i) => c.dataset.id !== pads[i].id)) {
      box.replaceChildren(...pads.map((p) => {
        const el = document.createElement('div'); el.className = 'pad'; el.dataset.id = p.id;
        el.innerHTML = '<p class="pad-name"></p><div class="sticks"><span class="stick"><i></i></span><span class="stick"><i></i></span></div><div class="pad-btns"></div>';
        $('.pad-name', el).textContent = p.id.replace(/\s*\(.*?Vendor.*\)$/i, '').replace(/\(STANDARD GAMEPAD.*\)/i, '').trim() || 'Controller';
        $('.pad-btns', el).replaceChildren(...PAD_BUTTONS.filter(([, i]) => i < p.buttons.length).map(([n, i]) => { const b = document.createElement('span'); b.className = 'pb'; b.dataset.i = i; b.textContent = n; return b; }));
        return el;
      }));
    }
    pads.forEach((p, k) => {
      const el = box.children[k];
      $$('.pb', el).forEach((b) => { const v = p.buttons[b.dataset.i]; b.classList.toggle('on', !!(v && (v.pressed || v.value > 0.3))); });
      const st = $$('.stick i', el);
      [[0, 1], [2, 3]].forEach(([x, y], j) => { st[j].style.transform = `translate(${(p.axes[x] || 0) * 22}px, ${(p.axes[y] || 0) * 22}px)`; });
    });
    padLoop = requestAnimationFrame(tick);
  };
  tick();
}
$('#pad-btn').onclick = openPads;
$('#pad-close').onclick = () => { $('#pad-sheet').hidden = true; cancelAnimationFrame(padLoop); };

// ---------------------------------------------------------------- Find my games
async function findGames() {
  const sheet = $('#import-sheet'), list = $('#import-list'), ok = $('#import-ok');
  sheet.hidden = false; ok.disabled = true; list.replaceChildren();
  $('#import-text').textContent = 'Looking through Steam and your Downloads, Desktop and Documents…';
  const mine = findGames.n = (findGames.n || 0) + 1;
  let r;
  try { r = await dx.scanGames(); } catch { if (mine === findGames.n) $('#import-text').textContent = "That didn't work. Close this and try again."; return; }
  if (mine !== findGames.n) return;
  const groups = [
    ['steam', 'From Steam', r.steam.filter((g) => !g.have), (g) => `${g.mac ? 'Mac version' : 'Windows version'}${g.installed ? '' : ', not installed'}`, (g) => g.art?.cover || g.art?.header],
    ['hidden', 'Removed earlier', r.hidden || [], (g) => (g.source === 'epic' ? 'Epic Games' : 'Steam, Windows version'), (g) => g.art?.cover],
    ['exes', 'Windows games in your folders', r.exes, (g) => g.loose || g.installer ? 'Looks like an installer or a lone download, so not ticked' : g.path.replace(/^\/Users\/[^/]+/, '~'), () => null],
    ['macGames', 'Mac games', r.macGames.filter((g) => !g.have), (g) => (g.tool ? 'Launcher or emulator, so not ticked' : 'Mac app'), () => null],
  ];
  let total = 0;
  for (const [key, label, items, sub, art] of groups) {
    if (!items.length) continue;
    const h = document.createElement('h3'); h.className = 'import-h'; h.textContent = `${label} (${items.length})`;
    const grid = document.createElement('div'); grid.className = 'import-grid';
    items.sort((a, b) => (b.installed ? 1 : 0) - (a.installed ? 1 : 0) || a.name.localeCompare(b.name));
    for (const g of items) {
      const l = document.createElement('label'); l.className = 'import-item';
      const pic = art(g);
      l.innerHTML = `<input type="checkbox"><span class="import-pic"></span><span class="import-txt"><b></b><small></small></span>`;
      if (pic) { const im = new Image(); im.src = fileUrl(pic); im.alt = ''; $('.import-pic', l).append(im); } else $('.import-pic', l).textContent = g.name[0];
      $('b', l).textContent = g.name; $('small', l).textContent = sub(g);
      const box = $('input', l); box.checked = !(g.loose || g.installer || g.tool || key === 'hidden'); box.dataset.key = key; box._g = g;
      grid.append(l); total++;
    }
    list.append(h, grid);
  }
  const count = () => { const n = $$('input:checked', list).length; ok.textContent = n ? `Add ${n} game${n === 1 ? '' : 's'}` : 'Add games'; ok.disabled = !n; };
  list.onchange = count; count();
  $('#import-text').textContent = total ? 'Untick anything you don\'t want. Windows-only Steam games play through DropExe\'s own Steam.' : 'No new games found. Drag a game\'s .exe onto the window to add it.';
  ok.onclick = async () => {
    const pick = { steam: [], exes: [], macGames: [], hidden: [] };
    for (const b of $$('input:checked', list)) pick[b.dataset.key].push(b._g);
    ok.disabled = true; ok.textContent = 'Adding…';
    let res;
    try { res = await dx.importGames(pick); } catch { toast("Some games couldn't be added. Try again.", 'error'); count(); return; }
    sheet.hidden = true;
    S.sel = res.added[0] || S.sel;
    await reload(res.added[0]);
    toast(`Added ${res.added.length} game${res.added.length === 1 ? '' : 's'}.`);
  };
}
$('#import-cancel').onclick = () => { $('#import-sheet').hidden = true; };
$('#find-btn').onclick = findGames;
$('#empty-find').onclick = findGames;

// ---------------------------------------------------------------- Make it run
function openFix(it) {
  S.fixing = it.id;
  $('#fix-title').textContent = `Making ${it.name} run`;
  $('#fix-text').textContent = 'DropExe tries one change at a time and keeps the first one that works. The game may open and close a few times.';
  $('#fix-steps').replaceChildren(...S.steps.map((s) => {
    const li = document.createElement('li'); li.dataset.step = s.id;
    li.innerHTML = '<span><b></b><small></small></span><span class="st"></span>';
    $('b', li).textContent = s.label; $('small', li).textContent = s.detail;
    return li;
  }));
  $('#fix-ask').hidden = true;
  $('#fix-close').textContent = 'Stop trying';
  $('#fix-sheet').hidden = false;
  dx.fix(it.id).then((r) => { if (r?.error) onFix({ id: it.id, state: 'error', error: r.error }); });
}
const FIX_TEXT = { trying: 'Trying', prep: 'Installing', crashed: 'Closed by itself', nothing: "Didn't open", ask: 'Stayed open', fixed: 'Works', cancelled: '', skipped: 'Not turned on' };
function onFix(f) {
  if (f.id !== S.fixing) return;
  if (f.state === 'failed' || f.state === 'cancelled') {
    $('#fix-ask').hidden = true;
    if (f.state === 'failed') {
      $('#fix-text').textContent = 'Nothing on the list got it running. Some games need parts of Windows that no Mac tool can copy yet, often anti-cheat or DirectX 12.';
      $('#fix-close').textContent = 'Close';
    } else $('#fix-sheet').hidden = true;
    return;
  }
  if (f.state === 'error') {
    $('#fix-ask').hidden = true;
    $$('#fix-steps li.trying').forEach((x) => { x.className = 'bad'; $('.st', x).textContent = 'Stopped'; });
    $('#fix-text').textContent = f.error;
    $('#fix-close').textContent = 'Close';
    return;
  }
  const li = $(`#fix-steps li[data-step="${f.step}"]`);
  if (!li) return;
  li.className = { trying: 'trying', prep: 'trying', crashed: 'bad', nothing: 'bad', ask: 'trying', fixed: 'good', skipped: 'skip' }[f.state] || '';
  $('.st', li).textContent = FIX_TEXT[f.state] || '';
  $('#fix-ask').hidden = f.state !== 'ask';
  if (f.state === 'fixed') {
    $('#fix-text').textContent = 'Fixed. DropExe saved this, so Play uses it from now on.';
    $('#fix-close').textContent = 'Done';
    reload();
  }
}
$('#fix-yes').onclick = () => { $('#fix-ask').hidden = true; dx.fixAnswer(true); };
$('#fix-no').onclick = () => { $('#fix-ask').hidden = true; dx.fixAnswer(false); };
$('#fix-close').onclick = () => { if ($('#fix-close').textContent === 'Stop trying') dx.fixCancel(); $('#fix-sheet').hidden = true; S.fixing = null; };

// ---------------------------------------------------------------- Apple's DirectX 12 engine
let gptkFor = null;
function openGptk(it) {
  gptkFor = it.id;
  $('#gptk-size').textContent = S.gptk?.sizeMB || 228;
  $('#gptk-err').hidden = true;
  $('#gptk-ok').disabled = false; $('#gptk-ok').textContent = 'Accept and download';
  $('#gptk-sheet').hidden = false;
  $('#gptk-ok').focus();
}
$('#gptk-read').onclick = () => dx.gptkLicence();
$('#gptk-cancel').onclick = () => { $('#gptk-sheet').hidden = true; gptkFor = null; };
$('#gptk-ok').onclick = async () => {
  $('#gptk-ok').disabled = true; $('#gptk-ok').textContent = 'Downloading…';
  const r = await dx.gptkAccept();
  S.gptk = (await dx.state()).gptk;
  if (!r.ok) { $('#gptk-err').textContent = r.error; $('#gptk-err').hidden = false; $('#gptk-ok').disabled = false; $('#gptk-ok').textContent = 'Try again'; return; }
  $('#gptk-sheet').hidden = true;
  const it = S.items.find((i) => i.id === gptkFor);
  gptkFor = null;
  if (it) { await dx.setGraphics(it.id, 'd3dmetal'); toast(`${it.name} now uses Apple D3DMetal.`); }
};

// ---------------------------------------------------------------- more menu
function openMenu(anchor) {
  const it = S.items.find((i) => i.id === S.sel);
  if (!it) return;
  const m = $('#menu');
  const g = it.fix?.graphics || 'dxmt';
  $$('[data-act^="graphics-"]', m).forEach((b) => { b.classList.toggle('on', b.dataset.act === `graphics-${g}`); b.hidden = !!it.mac; });
  // Apple's engine: Apple silicon only, and not inside Steam's drive (Steam runs on a different engine).
  $('[data-act="graphics-d3dmetal"]', m).hidden = !!it.mac || !S.gptk?.supported || !it.canGptk;
  $('[data-act="retina"]', m).classList.toggle('on', !!it.fix?.retina);
  $('[data-act="retina"]', m).hidden = !!it.mac;
  $('[data-act="drive"]', m).hidden = !!it.mac;
  $$('hr', m).forEach((h, i) => { h.hidden = !!it.mac && i < 2; });
  m.hidden = false;
  const r = anchor.getBoundingClientRect();
  const h = m.offsetHeight;
  m.style.left = `${Math.min(r.left, innerWidth - m.offsetWidth - 12)}px`;
  m.style.top = `${r.top - h - 8 > 10 ? r.top - h - 8 : r.bottom + 8}px`;
  $('button', m).focus();
}
document.addEventListener('mousedown', (e) => { if (!$('#menu').hidden && !e.target.closest('#menu') && !e.target.closest('#more-btn')) $('#menu').hidden = true; });
$('#menu').addEventListener('click', async (e) => {
  const act = e.target.closest('button')?.dataset.act;
  if (!act) return;
  $('#menu').hidden = true;
  const it = S.items.find((i) => i.id === S.sel);
  if (!it) return;
  if (act === 'rename') renameInline(it);
  else if (act === 'graphics-d3dmetal' && !(S.gptk?.accepted && S.gptk?.installed)) openGptk(it);
  else if (act.startsWith('graphics-')) { const g = act.slice(9); await dx.setGraphics(it.id, g); toast(`${it.name} now uses ${g === 'd3dmetal' ? GRAPHICS[g] : GRAPHICS[g].toLowerCase()}.`); }
  else if (act === 'drive') dx.openDrive(it.id);
  else if (act === 'log') { $('#log-text').textContent = (await dx.log(it.id)) || 'Nothing yet. Press Play first.'; $('#log-sheet').hidden = false; }
  else if (act === 'retina') { const on = !it.fix?.retina; await dx.setRetina(it.id, on); toast(on ? `${it.name} will draw at full Retina sharpness next time you play.` : `${it.name} is back to normal resolution.`); }
  else if (act === 'remove') openRemove(it);
});
function renameInline(it) {
  const t = $('#hero-title');
  // Games with a logo hide the text title: show it while renaming.
  t.classList.remove('sr'); $('#hero-logo').hidden = true;
  const back = () => { const now = S.items.find((i) => i.id === S.sel); if (now?.art?.logo) { t.classList.add('sr'); $('#hero-logo').hidden = false; } };
  t.contentEditable = 'plaintext-only'; t.focus();
  document.getSelection().selectAllChildren(t);
  const done = (save) => { t.contentEditable = 'false'; t.onkeydown = t.onblur = null; if (save) dx.rename(it.id, t.textContent); else t.textContent = it.name; back(); };
  t.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); done(true); } if (e.key === 'Escape') done(false); };
  t.onblur = () => done(true);
}
$('#log-close').onclick = () => { $('#log-sheet').hidden = true; };

// ---------------------------------------------------------------- setup
async function setup() {
  $('#setup').hidden = false;
  $('#setup-go').onclick = async () => {
    $('#setup-go').hidden = true; $('#setup-bar').hidden = false;
    const r = await dx.installEngine();
    if (!r.ok) {
      $('#setup-step').textContent = `${r.error} Check your internet and try again.`;
      $('#setup-go').hidden = false; $('#setup-go').textContent = 'Try again';
      return;
    }
    S.engine.installed = true;
    $('#setup').hidden = true;
    renderShelf();
  };
}
dx.on.engine((s) => {
  $('#setup-bar i').style.width = `${Math.round(s.progress * 100)}%`;
  $('#setup-step').textContent = s.step === 'rosetta' ? 'Asking macOS for Rosetta, so Windows programs can run on Apple chips'
    : s.step === 'download' ? `Downloading the Windows engine, ${Math.round(s.progress * 100)}%`
      : s.step === 'unpack' ? 'Unpacking' : 'Ready';
});

// ---------------------------------------------------------------- jobs, live updates
dx.on.job((j) => {
  if (j.done) S.jobs.delete(j.id); else S.jobs.set(j.id, j);
  const cur = [...S.jobs.values()].pop();
  $('#job').hidden = !cur;
  if (cur) { $('.job-text').textContent = cur.text; $('.job-bar i').style.width = `${Math.round((cur.progress || 0) * 100)}%`; }
  if (S.tab === 'stores') renderStores();
});
dx.on.library((items) => { S.items = items; for (const i of items) if (!i.running) S.playing.delete(i.id); renderShelf(); });
dx.on.playing(({ id }) => { S.playing.add(id); renderShelf(); });
dx.on.fix(onFix);
dx.on.toast((t) => toast(t.text, t.kind));
dx.on.openFiles((files) => { if (S.engine?.installed) addFiles(files); else toast('Set up DropExe first, then open that file again.'); });
dx.on.update((u) => {
  if (u.state !== 'available') return;
  const el = $('#update'); el.hidden = false;
  el.innerHTML = 'DropExe <span></span> is out. <button>Download</button>';
  $('span', el).textContent = u.version;
  $('button', el).onclick = () => dx.openUpdate(u.url);
});

async function reload(newId) {
  S.items = await dx.refresh();
  renderShelf(newId);
}

// ---------------------------------------------------------------- wiring
$$('.tab').forEach((t) => t.addEventListener('click', () => switchTab(t.dataset.tab)));
$('[data-goto="stores"]').onclick = () => switchTab('stores');
$('#play-btn').onclick = playSel;
$('#fix-btn').onclick = () => { const it = S.items.find((i) => i.id === S.sel); if (it) openFix(it); };
$('#mac-btn').onclick = async () => {
  const it = S.items.find((i) => i.id === S.sel);
  if (!it) return;
  if (it.macApp) return dx.showMacApp(it.id);
  const r = await dx.macApp(it.id);
  if (r.ok) toast(`${it.name} is in Launchpad and Spotlight now.`);
};
$('#more-btn').onclick = (e) => openMenu(e.currentTarget);
$('#search').addEventListener('input', (e) => setQuery(e.target.value));
$('#search').addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (S.query) setQuery(''); else e.target.blur(); }
  // Enter or Down moves to the game found; Enter again plays it.
  if ((e.key === 'Enter' || e.key === 'ArrowDown') && !e.isComposing && visible().length) { e.preventDefault(); e.stopPropagation(); $('.cover.sel')?.focus(); }
});
$('#search-clear').onclick = () => { setQuery(''); $('#search').focus(); };
$('#no-match-clear').onclick = () => { setQuery(''); $('#search').focus(); };
$$('.views button').forEach((b) => { b.onclick = () => setView(b.dataset.view, true); });
$('#add-btn').onclick = async () => { const f = await dx.chooseFiles(); if (f.length) addFiles(f); };
$('#by').onclick = () => window.open('https://hollowbit.dev/');
$('#wine-btn').onclick = () => { $('#wine-sheet').hidden = false; $('#wine-close').focus(); };
$('#wine-close').onclick = () => { $('#wine-sheet').hidden = true; $('#wine-btn').focus(); };
$('#wine-crossover').onclick = () => window.open('https://www.codeweavers.com/crossover');
$('#wine-donate').onclick = () => window.open('https://www.winehq.org/donate');

document.addEventListener('keydown', (e) => {
  if (e.target.isContentEditable || !$('#fix-sheet').hidden || !$('#pick-sheet').hidden || !$('#import-sheet').hidden || !$('#gptk-sheet').hidden) return;
  if (!$('#wine-sheet').hidden) { if (e.key === 'Escape') $('#wine-close').click(); return; }
  if (e.key === 'Escape') { $('#menu').hidden = true; $('#log-sheet').hidden = true; $('#remove-sheet').hidden = true; if (!$('#pad-sheet').hidden) $('#pad-close').click(); }
  if (e.metaKey && e.key.toLowerCase() === 'f' && S.items.length && S.engine?.installed && !$('.sheet:not([hidden])')) {
    e.preventDefault();
    if (S.tab !== 'library') switchTab('library');
    $('#menu').hidden = true;
    $('#search').focus(); $('#search').select();
    return;
  }
  if (e.target.id === 'search') return; // arrows move the cursor there
  if (S.tab !== 'library' || !$('#menu').hidden || $('.sheet:not([hidden])')) return;
  const list = visible(); const i = list.findIndex((x) => x.id === S.sel);
  const go = (k) => { e.preventDefault(); select(list[k].id, true); if (document.activeElement?.classList.contains('cover')) $('.cover.sel').focus({ preventScroll: true }); };
  if (S.view === 'gallery' && i >= 0 && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
    const cols = getComputedStyle($('#shelf')).gridTemplateColumns.split(' ').length;
    const lastRow = Math.floor((list.length - 1) / cols), row = Math.floor(i / cols);
    if (e.key === 'ArrowDown' && row < lastRow) go(Math.min(i + cols, list.length - 1));
    else if (e.key === 'ArrowUp' && row > 0) go(i - cols);
    else e.preventDefault();
  }
  if (e.key === 'ArrowRight' && i < list.length - 1) go(i + 1);
  if (e.key === 'ArrowLeft' && i > 0) go(i - 1);
  if (e.key === 'Enter' && document.activeElement?.classList.contains('cover')) { e.preventDefault(); playSel(); }
});

(async function start() {
  const st = await dx.state();
  Object.assign(S, { items: st.items, stores: st.stores, steps: st.steps, engine: st.engine, gptk: st.gptk });
  $('#ver').textContent = st.version;
  setView(st.settings?.libraryView);
  if (!st.engine.installed) setup();
  // A refresh that fails still shows the library as it was.
  if (st.engine.installed) S.items = await dx.refresh().catch(() => st.items);
  renderShelf();
})();
window.__dragUi = (on, bad) => dragUi(on, bad); // used by test/shots.mjs
// Coming back to the window picks up games installed meanwhile (in Steam, Epic or elsewhere).
let lastFocusScan = 0;
window.addEventListener('focus', async () => {
  if (!S.engine?.installed || Date.now() - lastFocusScan < 10000) return;
  lastFocusScan = Date.now();
  S.items = await dx.refresh();
  renderShelf();
});
