// Search and gallery view, in the demo library. node test/search.mjs <screenshot prefix>
import { _electron as electron } from 'playwright';
import fs from 'fs';
import os from 'os';
import path from 'path';
const out = process.argv[2];
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'dropexe-search-'));
const open = async () => {
  const app = await electron.launch({ args: ['.'], env: { ...process.env, DROPEXE_DEMO: '1', DROPEXE_USERDATA: data } });
  const w = await app.firstWindow();
  w.on('pageerror', (e) => { console.log('FAIL page error', e.message); process.exitCode = 1; });
  await w.waitForSelector('#shelf .cover');
  return { app, w };
};
const ok = (name, v) => { console.log(v ? 'ok  ' : 'FAIL', name); if (!v) process.exitCode = 1; };
let { app, w } = await open();
const size = async (x, y) => { await app.evaluate(({ BrowserWindow }, [a, b]) => BrowserWindow.getAllWindows()[0].setContentSize(a, b), [x, y]); await w.waitForTimeout(500); };
const names = () => w.$$eval('#shelf .cover:not([hidden])', (c) => c.map((x) => x.getAttribute('aria-label')));
const sel = () => w.evaluate(() => S.items.find((i) => i.id === S.sel)?.name);
const shot = async (n) => { if (out) { await w.waitForTimeout(1200); await w.screenshot({ path: `${out}-${n}.png` }); } };
await size(1280, 800);
await w.waitForTimeout(20000); // demo art comes from the internet
const total = (await names()).length;
await shot('shelf');

await w.keyboard.press('Meta+f');
ok('Cmd+F focuses search', await w.evaluate(() => document.activeElement.id === 'search'));
await w.keyboard.type('HOLLOW kn');
ok('finds by words, any case', (await names()).join() === 'Hollow Knight');
ok('selects the match', await sel() === 'Hollow Knight');
await shot('search');
await w.keyboard.press('ArrowLeft');
ok('arrows stay in the box', await sel() === 'Hollow Knight');
await w.keyboard.press('Enter');
ok('Enter goes to the cover, does not play', await w.evaluate(() => document.activeElement.classList.contains('sel')));
await w.fill('#search', 'stardewvalley');
ok('spaces optional', (await names()).join() === 'Stardew Valley');
await w.fill('#search', 'notepad');
ok('finds apps', (await names()).join() === 'Notepad++');
await w.fill('#search', 'epic');
ok('finds stores', (await names()).includes('Epic Games'));
await w.fill('#search', 'zzzz');
ok('no match message, no Play', await w.isVisible('#no-match') && !(await w.isVisible('#play-btn')));
await shot('nomatch');
await w.evaluate(() => renderShelf());
ok('library update keeps the search', await w.isVisible('#no-match'));
await w.click('#no-match-clear');
ok('clear brings all back', (await names()).length === total);
await w.fill('#search', 'port');
await w.evaluate(() => renderShelf('steam-1145360'));
ok('a new game clears the search', (await names()).length === total && await w.inputValue('#search') === '');
await w.fill('#search', 'cel');
await w.focus('#search');
await w.keyboard.press('Escape');
ok('Escape clears', (await names()).length === total);

await w.click('[data-view="gallery"]');
await w.evaluate(() => select(ordered()[0].id, true));
await shot('gallery');
await w.focus('.cover.sel');
await w.keyboard.press('ArrowDown');
ok('Down moves one row', await w.evaluate(() => {
  const all = $$('#shelf .cover'), cols = getComputedStyle($('#shelf')).gridTemplateColumns.split(' ').length;
  return all.indexOf($('.cover.sel')) === cols;
}));
await w.evaluate(() => renderShelf());
ok('library update keeps keyboard focus', await w.evaluate(() => document.activeElement.classList.contains('sel')));
await w.fill('#search', 'ce');
ok('search in gallery', (await names()).includes('Celeste'));
await shot('gallery-search');
await w.fill('#search', '');
await w.click('#more-btn');
await shot('gallery-menu');
await w.keyboard.press('Escape');
await w.evaluate(() => select('app-npp', true));
await shot('gallery-app');
await w.evaluate(() => dragUi(true));
await shot('gallery-drop');
await w.evaluate(() => dragUi(false));
await w.waitForTimeout(500);

// a big library, the smallest window, a download running
await w.evaluate(() => {
  const b = S.items[0];
  S.items = [...S.items, ...Array.from({ length: 120 }, (_, i) => ({ ...b, id: 'x' + i, name: 'A very long game name that goes on ' + i, lastPlayed: 0 }))];
  renderShelf();
  select('x119', true);
  $('#job').hidden = false;
  $('.job-text').textContent = 'Downloading the Windows engine for Steam, 45%';
});
await size(980, 640);
await w.waitForTimeout(900);
await w.evaluate(() => select('x119', true));
await shot('gallery-small');
ok('selected cover is in view', await w.evaluate(() => {
  const c = $('.cover.sel').getBoundingClientRect(), s = $('#shelf').getBoundingClientRect();
  return c.top >= s.top && c.bottom <= s.bottom;
}));
ok('rows never overlap in a big library', await w.evaluate(() => { const a = $$('#shelf .cover'), cols = getComputedStyle($('#shelf')).gridTemplateColumns.split(' ').length; return a[cols].offsetTop >= a[0].offsetTop + a[0].offsetHeight + 20; }));
const fits = () => w.evaluate(() => {
  const box = (s) => $(s).getBoundingClientRect();
  return box('.lib-tools').right <= box('.top-right').left && box('#add-btn').right <= innerWidth
    && box('#hero-title').right <= box('.hero-actions').left && box('.hero-actions').right <= innerWidth;
});
ok('nothing overlaps at 980', await fits());
await size(1200, 720);
ok('nothing overlaps at 1200', await fits());
ok('searching 130 games is quick', await w.evaluate(() => { const t = performance.now(); setQuery('long name 7'); void document.body.offsetHeight; return performance.now() - t; }) < 30);
await w.click('.tab[data-tab="stores"]');
ok('tools hidden on Stores', !(await w.isVisible('#lib-tools')));
await app.close();

({ app, w } = await open());
await w.waitForTimeout(800);
ok('gallery is remembered after a restart', await w.evaluate(() => document.body.classList.contains('gallery')));
ok('update setting untouched', JSON.parse(fs.readFileSync(path.join(data, 'settings.json'), 'utf8')).autoUpdate === true);
await app.close();
