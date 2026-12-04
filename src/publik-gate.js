// Sign in with publik for the publik edition (built with `npm run dist:publik`).
// The normal Hollowbit build never loads this file and never asks for an account.
const { BrowserWindow, dialog } = require('electron');
const { ensureSignedIn } = require('./publik');

// The sign-in runs in a child window with an in-memory session. No browser opens.
function signInWindow(parent, embedUrl) {
  return new Promise((resolve) => {
    const win = new BrowserWindow({ parent, modal: true, width: 480, height: 720, title: 'Sign in with publik',
      webPreferences: { partition: 'publik-embed', sandbox: true, contextIsolation: true, nodeIntegration: false } });
    let result = 'closed';
    const watch = (url) => {
      if (result === 'done' || !new URL(url).pathname.startsWith('/embed/done')) return;
      result = 'done';
      if (win.webContents.isLoading()) win.webContents.once('did-finish-load', () => win.close()); else win.close();
    };
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event) => { if (!/^(https?|about|blob|data):/.test(event.url)) event.preventDefault(); });
    win.webContents.on('did-navigate', (_e, url) => watch(url));
    win.webContents.on('did-navigate-in-page', (_e, url, isMainFrame) => { if (isMainFrame) watch(url); });
    win.on('closed', () => resolve(result));
    void win.loadURL(embedUrl);
  });
}

async function publikGate(main) {
  const ui = {
    show: async (s, signal) => s.buttons[(await dialog.showMessageBox(main, { title: s.title, message: s.title,
      detail: [s.body, s.note].filter(Boolean).join('\n\n'), buttons: s.buttons.map((b) => b.label), noLink: true, signal })).response].action,
    signIn: (embedUrl) => signInWindow(main, embedUrl),
  };
  return ensureSignedIn(ui);
}

module.exports = { publikGate };
