// Packaged build opens, and search and gallery work (demo library). node test/packaged-smoke.mjs <empty data folder>
import { _electron as electron } from 'playwright';
const app = await electron.launch({ executablePath: 'dist/mac-arm64/DropExe.app/Contents/MacOS/DropExe', env: { ...process.env, DROPEXE_DEMO: '1', DROPEXE_USERDATA: process.argv[2] } });
const w = await app.firstWindow();
await w.waitForSelector('#shelf .cover');
await w.waitForTimeout(1000);
console.log('version', await w.textContent('#ver'));
await w.fill('#search', 'hades');
console.log('search finds', await w.$$eval('#shelf .cover:not([hidden])', (c) => c.map((x) => x.getAttribute('aria-label')).join()));
await w.fill('#search', '');
await w.click('[data-view="gallery"]');
console.log('gallery', await w.evaluate(() => getComputedStyle(document.querySelector('#shelf')).display));
await app.close();
