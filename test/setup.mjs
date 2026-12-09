// Fresh engine setup from an empty folder (catches moved download links). node test/setup.mjs <empty userdata>
import { _electron as electron } from 'playwright';
const ud = process.argv[2];
const app = await electron.launch({ args: ['.'], env: { ...process.env, DROPEXE_USERDATA: ud } });
const w = await app.firstWindow();
const t0 = Date.now();
await w.click('#setup-go');
const r = await Promise.race([
  w.waitForSelector('#setup', { state: 'hidden', timeout: 600000 }).then(() => 'ok'),
  w.waitForSelector('#setup-go:visible', { timeout: 600000 }).then(async () => 'FAIL: ' + (await w.textContent('#setup-step'))),
]);
console.log(r, `${((Date.now() - t0) / 1000).toFixed(0)}s`);
const st = await w.evaluate(() => window.dx.state());
console.log('engine installed:', st.engine?.installed);
await app.close();
process.exit(r === 'ok' ? 0 : 1);
