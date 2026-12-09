// Small download helper shared by the engine, stores and fixer.
const fs = require('fs');
const fsp = fs.promises;

// Retries up to 3 times; a slow or dropped connection shouldn't fail a 250 MB store installer.
async function download(url, dest, onProgress = () => {}) {
  let err;
  const full = () => err && err.code === 'ENOSPC';
  for (let i = 0; i < 3; i++) {
    try { return await once(url, dest, onProgress); } catch (e) {
      err = e;
      // A missing file won't appear on retry, and it isn't the user's internet.
      if (e.status === 404 || e.status === 410) throw Object.assign(new Error(`A download link on ${new URL(url).hostname} has moved. Update DropExe, or report it on GitHub.`), { gone: true });
      await new Promise((r) => setTimeout(r, 2000 * (i + 1)));
    }
  }
  if (full()) throw new Error('Your Mac is out of disk space. Free some up and try again.');
  throw new Error(`Couldn't download ${new URL(url).hostname}. Check your internet and try again.`);
}
async function once(url, dest, onProgress) {
  const { net } = require('electron');
  // A connection that goes quiet for a minute is dead: stop, so the retry can start.
  const ctl = new AbortController();
  let quiet;
  const alive = () => { clearTimeout(quiet); quiet = setTimeout(() => ctl.abort(), 60000); };
  alive();
  try { return await save(await net.fetch(url, { redirect: 'follow', signal: ctl.signal }), dest, onProgress, alive); } finally { clearTimeout(quiet); }
}
async function save(res, dest, onProgress, alive) {
  if (!res.ok) throw Object.assign(new Error(`Download failed (${res.status})`), { status: res.status });
  const total = Number(res.headers.get('content-length')) || 0;
  const out = fs.createWriteStream(dest + '.part');
  let failed = null; // e.g. the disk is full
  out.on('error', (e) => { failed = e; });
  let got = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    alive();
    got += value.length;
    if (failed) throw failed;
    if (!out.write(value)) await new Promise((r) => { out.once('drain', r); out.once('error', r); });
    if (total) onProgress(got / total);
  }
  await new Promise((r, j) => out.end((e) => (e ? j(e) : r())));
  if (failed) throw failed;
  if (total && got !== total && !res.headers.get('content-encoding')) throw new Error('The download was cut short.');
  await fsp.rename(dest + '.part', dest);
  return dest;
}
// Tries each mirror in turn when a link has moved (e.g. a renamed release asset).
async function downloadAny(urls, dest, onProgress) {
  for (let i = 0; ; i++) {
    try { return await download(urls[i], dest, onProgress); } catch (e) { if (!e.gone || i === urls.length - 1) throw e; }
  }
}
module.exports = { download, downloadAny };
