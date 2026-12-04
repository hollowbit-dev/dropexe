// publik module (from https://publikhq.com/sdk/publik.ts.md): Sign in with publik + usage counting. Used only in the publik edition build.
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
var p_dropexe_exports = {};
__export(p_dropexe_exports, {
  APP_SLUG: () => APP_SLUG,
  APP_VERSION: () => APP_VERSION,
  DEFAULT_BASE_URL: () => DEFAULT_BASE_URL,
  MODELS: () => MODELS,
  USES_AI: () => USES_AI,
  clientConfig: () => clientConfig,
  credentialPath: () => credentialPath,
  ensureSignedIn: () => ensureSignedIn,
  gateScreen: () => gateScreen,
  insideUrlOf: () => insideUrlOf,
  offerPlan: () => offerPlan,
  provision: () => provision,
  readCredential: () => readCredential,
  readWallet: () => readWallet,
  resolveProvider: () => resolveProvider,
  search: () => search,
  selfTest: () => selfTest,
  setChoice: () => setChoice,
  startTelemetry: () => startTelemetry,
  terminalUI: () => terminalUI,
  topUpUrlFrom402: () => topUpUrlFrom402
});
module.exports = __toCommonJS(p_dropexe_exports);
var import_node_crypto = require("node:crypto");
var import_node_child_process = require("node:child_process");
var import_node_fs = require("node:fs");
var import_node_os = require("node:os");
var import_node_path = require("node:path");
var import_promises = require("node:readline/promises");
const APP_SLUG = "dropexe";
const APP_VERSION = "1.2.1";
const USES_AI = false;
const ORIGIN = process.env.PUBLIK_ORIGIN || "https://publikhq.com";
const DEFAULT_BASE_URL = `${ORIGIN}/api/v1`;
const MODELS = { fast: "publik-fast", balanced: "publik-balanced", smart: "publik-smart" };
const POLL_MS = 3e3, POLL_LIMIT_MS = 10 * 6e4;
const OS = { darwin: "macos", win32: "windows", linux: "linux" }[(0, import_node_os.platform)()];
function appToken() {
  const env = process.env.PUBLIK_APP_TOKEN?.trim();
  if (env) return env;
  for (let dir = __dirname; ; dir = (0, import_node_path.dirname)(dir)) {
    const file = (0, import_node_path.join)(dir, "publik-app-token.txt");
    if ((0, import_node_fs.existsSync)(file)) return (0, import_node_fs.readFileSync)(file, "utf8").trim();
    if ((0, import_node_path.dirname)(dir) === dir) return "";
  }
}
function publikDir() {
  const os = (0, import_node_os.platform)();
  const base = os === "darwin" ? (0, import_node_path.join)((0, import_node_os.homedir)(), "Library", "Application Support") : os === "win32" ? process.env.LOCALAPPDATA ?? (0, import_node_path.join)((0, import_node_os.homedir)(), "AppData", "Local") : process.env.XDG_CONFIG_HOME ?? (0, import_node_path.join)((0, import_node_os.homedir)(), ".config");
  return (0, import_node_path.join)(base, "publik");
}
const credentialPath = () => (0, import_node_path.join)(publikDir(), "apps", `${APP_SLUG}.json`);
function readCredential() {
  try {
    const c = JSON.parse((0, import_node_fs.readFileSync)(credentialPath(), "utf8"));
    return typeof c.key === "string" && c.key.startsWith("pk_") ? c : null;
  } catch {
    return null;
  }
}
function writeCredential(c) {
  const file = credentialPath();
  (0, import_node_fs.mkdirSync)((0, import_node_path.dirname)(file), { recursive: true });
  (0, import_node_fs.writeFileSync)(file, JSON.stringify(c ?? {}, null, 2), { mode: 384 });
  (0, import_node_fs.chmodSync)(file, 384);
}
function setChoice(choice) {
  const c = readCredential();
  if (c) writeCredential({ ...c, choice });
}
function resolveProvider(userKey) {
  if (process.env.PUBLIK_API_KEY) return { kind: "publik", baseURL: process.env.PUBLIK_API_BASE_URL ?? DEFAULT_BASE_URL, apiKey: process.env.PUBLIK_API_KEY };
  const c = readCredential();
  if (c?.choice === "publik") return { kind: "publik", baseURL: c.base_url || DEFAULT_BASE_URL, apiKey: c.key };
  return userKey?.apiKey ? { kind: "own", ...userKey } : { kind: "needs_own_key" };
}
async function provision() {
  const token = appToken();
  if (!token.startsWith("pat_")) throw new Error("This build has no publik app token. Ask the developer for a new build.");
  const prior = readCredential();
  let installId = prior?.install_id ?? (0, import_node_crypto.randomUUID)();
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(`${ORIGIN}/api/v1/installs`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      signal: AbortSignal.timeout(2e4),
      body: JSON.stringify({
        app_token: token,
        app_slug: APP_SLUG,
        app_version: APP_VERSION,
        os: OS ?? "linux",
        ...(0, import_node_os.arch)() === "arm64" || (0, import_node_os.arch)() === "x64" ? { arch: (0, import_node_os.arch)() } : {},
        device_name: (0, import_node_os.hostname)().slice(0, 120),
        install_id: installId,
        disclosure_version: 1,
        dialects: ["chat_completions"]
      })
    });
    const body = await res.json().catch(() => ({}));
    const key = body.key ?? (res.status === 200 ? prior?.key ?? null : null);
    if ((res.status === 201 || res.status === 200) && key) {
      const c = {
        key,
        base_url: body.base_url ?? DEFAULT_BASE_URL,
        install_id: body.install_id ?? installId,
        claim_url: body.claim_url ?? null,
        embed_url: body.embed_url ?? null,
        choice: prior?.choice ?? null
      };
      writeCredential(c);
      return c;
    }
    if (res.status === 200 || body.error?.type === "install_revoked") {
      installId = (0, import_node_crypto.randomUUID)();
      continue;
    }
    throw new Error(body.error?.message ?? `publik could not set up this computer (${res.status}).`);
  }
  throw new Error("publik could not set up this computer.");
}
async function readWallet(key) {
  const res = await fetch(`${ORIGIN}/api/v1/wallet`, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15e3) });
  const b = await res.json().catch(() => ({}));
  if (!res.ok || typeof b.claim_state !== "string") return { status: res.status, wallet: null, message: b.error?.message ?? null };
  return { status: res.status, message: null, wallet: { ...b, embed_url: b.embed_url ?? null, account: b.account ?? null, plan: b.plan ?? { kind: "none", label: null }, balance_micros: b.balance_micros ?? 0 } };
}
function gateScreen(id, w, note = null, message, browser = false) {
  if (id === "unreachable") return { id, title: "Sign in with publik", body: message ?? "publik is not reachable. Check your connection.", note, buttons: [{ action: "retry", label: "Retry" }] };
  if (id === "sign_in") return {
    id,
    title: "Sign in with publik",
    note,
    buttons: [{ action: "sign_in", label: "Sign in with publik" }],
    body: browser ? "This app uses your publik account. Click Sign in with publik, then sign in in your browser. This window continues when you are signed in." : "This app uses your publik account. Click Sign in with publik and sign in here. No browser opens."
  };
  const who = w?.account?.handle ? `You are signed in as @${w.account.handle}.` : "You are signed in to publik.";
  if (!w || w.plan.kind === "none" && w.balance_micros === 0) return {
    id,
    title: "Choose how to pay for AI",
    note,
    body: `${who} This app uses AI. Get a publik plan, or use your own key.`,
    buttons: [{ action: "get_plan", label: "Get a plan" }, { action: "own_key", label: "Use my own key" }]
  };
  const what = w.plan.kind === "plan" ? `Your plan: ${w.plan.label ?? "publik"}.` : "You have publik use ready.";
  return {
    id,
    title: "Connect your plan",
    note,
    body: `${who} ${what} Connect it to use AI in this app, or use your own key.`,
    buttons: [{ action: "connect", label: "Connect your plan" }, { action: "own_key", label: "Use my own key" }]
  };
}
async function ask(ui, screen, key, until) {
  const stop = new AbortController();
  const poll = async () => {
    for (const end = Date.now() + POLL_LIMIT_MS; Date.now() < end && !stop.signal.aborted; ) {
      await new Promise((r) => setTimeout(r, POLL_MS));
      if (stop.signal.aborted) break;
      const w = await readWallet(key).then((r) => r.wallet, () => null);
      if (w && until(w)) return "done";
    }
    return "timeout";
  };
  try {
    return await Promise.race([ui.show(screen, stop.signal), ...until ? [poll()] : []]);
  } finally {
    stop.abort();
  }
}
async function ensureSignedIn(ui = terminalUI()) {
  if (process.env.PUBLIK_SELF_TEST) {
    (0, import_node_fs.writeSync)(1, `${await selfTest()}
`);
    process.exit(0);
    await new Promise(() => {
    });
  }
  let signNote = null, signPoll = true;
  for (; ; ) {
    let c, r;
    try {
      c = process.env.PUBLIK_API_KEY ? { key: process.env.PUBLIK_API_KEY, base_url: DEFAULT_BASE_URL, install_id: "", claim_url: null, embed_url: null } : readCredential() ?? await provision();
      r = await readWallet(c.key);
    } catch (e) {
      const offline = e instanceof TypeError || e instanceof Error && /abort|timeout/i.test(e.name);
      await ask(ui, gateScreen("unreachable", null, null, offline ? void 0 : String(e.message)));
      continue;
    }
    if (r.status === 401 && !process.env.PUBLIK_API_KEY) {
      writeCredential(null);
      continue;
    }
    const w = r.wallet;
    if (!w) {
      await ask(ui, gateScreen("unreachable", null, null, r.message ?? void 0));
      continue;
    }
    if (w.claim_state !== "claimed") {
      const browser = !ui.signIn, claim = w.claim_url ?? c.claim_url;
      const a = await ask(ui, gateScreen("sign_in", w, signNote, void 0, browser), c.key, browser && signPoll ? (x) => x.claim_state === "claimed" : void 0);
      const embed = w.embed_url ?? c.embed_url ?? claim?.replace("/claim/", "/embed/claim/");
      if (a === "sign_in" && ui.signIn) {
        if (embed) await ui.signIn(embed);
      } else if (a === "sign_in") {
        ui.openUrl?.(claim ?? `${ORIGIN}/wallet`);
        signNote = "Waiting for you to sign in in your browser.";
        signPoll = true;
      }
      if (a === "timeout") {
        signNote = "No sign-in after 10 minutes. Click Sign in with publik to try again.";
        signPoll = false;
      }
      continue;
    }
    let choice = USES_AI ? readCredential()?.choice ?? null : null;
    if (USES_AI && !choice) {
      choice = "publik";
      setChoice(choice);
    }
    startTelemetry();
    return { key: c.key, wallet: w, choice };
  }
}
async function selfTest() {
  try {
    const r = await readWallet((await provision()).key);
    if (!r.wallet) throw new Error(r.message ?? `GET /wallet answered ${r.status}`);
    return `publik self-test: ok ${APP_SLUG} ${APP_VERSION}`;
  } catch (e) {
    const offline = e instanceof TypeError || e instanceof Error && /abort|timeout/i.test(e.name);
    return `publik self-test: failed: ${offline ? "publik is not reachable. Check your connection." : e instanceof Error ? e.message : String(e)}`;
  }
}
function terminalUI() {
  return {
    async show(s, signal) {
      console.log(`
${s.title}
${s.body}${s.note ? `
${s.note}` : ""}
${s.buttons.map((b, i) => `  ${i + 1}. ${b.label}`).join("\n")}`);
      const rl = (0, import_promises.createInterface)({ input: process.stdin, output: process.stdout });
      try {
        for (; ; ) {
          const n = Number(await rl.question(s.buttons.length > 1 ? "Type a number and press Enter: " : "Press Enter: ", { signal }) || 1);
          if (s.buttons[n - 1]) return s.buttons[n - 1].action;
        }
      } catch {
        return new Promise(() => {
        });
      } finally {
        rl.close();
      }
    },
    openUrl(url) {
      console.log(`Open this link if your browser does not open: ${url}`);
      const [cmd, args] = (0, import_node_os.platform)() === "darwin" ? ["open", [url]] : (0, import_node_os.platform)() === "win32" ? ["rundll32", ["url.dll,FileProtocolHandler", url]] : ["xdg-open", [url]];
      try {
        (0, import_node_child_process.spawn)(cmd, args, { detached: true, stdio: "ignore" }).on("error", () => {
        }).unref();
      } catch {
      }
    }
  };
}
let timer = null, installIdOnce = null;
function usageOff() {
  const dnt = (process.env.DO_NOT_TRACK ?? "").trim().toLowerCase();
  if (dnt !== "" && dnt !== "0" && dnt !== "false") return true;
  if (["0", "false", "off"].includes((process.env.PUBLIK_TELEMETRY ?? "").trim().toLowerCase())) return true;
  try {
    return JSON.parse((0, import_node_fs.readFileSync)((0, import_node_path.join)(publikDir(), "consent.json"), "utf8")).usage === false;
  } catch {
    return false;
  }
}
function telemetryInstallId() {
  const file = (0, import_node_path.join)(publikDir(), "telemetry.json");
  const saved = () => {
    try {
      const id = String(JSON.parse((0, import_node_fs.readFileSync)(file, "utf8")).install_id).toLowerCase();
      return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id) ? id : null;
    } catch {
      return null;
    }
  };
  if (installIdOnce ??= saved()) return installIdOnce;
  const fresh = (0, import_node_crypto.randomUUID)();
  try {
    (0, import_node_fs.mkdirSync)(publikDir(), { recursive: true, mode: 448 });
    (0, import_node_fs.writeFileSync)(file, JSON.stringify({ install_id: fresh, created_at: (/* @__PURE__ */ new Date()).toISOString().replace(/\.\d+Z$/, "Z") }) + "\n", { flag: "wx", mode: 384 });
    return installIdOnce = fresh;
  } catch {
    return installIdOnce = saved() ?? fresh;
  }
}
async function sendEvent(event) {
  const say = (result) => {
    if (process.env.PUBLIK_TELEMETRY_DEBUG === "1") process.stderr.write(`publik-telemetry: ${event} -> ${result}
`);
  };
  try {
    if (!OS) return;
    if (usageOff()) return say("off (opt-out)");
    const key = process.env.PUBLIK_API_KEY || readCredential()?.key;
    const body = {
      v: 1,
      app: APP_SLUG,
      install_id: telemetryInstallId(),
      event,
      app_version: APP_VERSION.replace(/^v/i, ""),
      os: OS,
      ...(0, import_node_os.arch)() === "arm64" || (0, import_node_os.arch)() === "x64" ? { arch: (0, import_node_os.arch)() } : {}
    };
    const res = await fetch(process.env.PUBLIK_TELEMETRY_URL || `${ORIGIN}/api/v1/telemetry`, {
      method: "POST",
      signal: AbortSignal.timeout(5e3),
      headers: { "content-type": "application/json", ...key?.startsWith("pk_") ? { authorization: `Bearer ${key}` } : {} },
      body: JSON.stringify(body)
    });
    say(res.status);
  } catch (e) {
    say(e instanceof Error ? e.name : "error");
  }
}
function startTelemetry() {
  if (timer) return;
  const s = Number(process.env.PUBLIK_TELEMETRY_INTERVAL_SECONDS);
  timer = setInterval(() => void sendEvent("active_session"), (s >= 1 && s <= 86400 ? s : 1800) * 1e3);
  timer.unref?.();
  void sendEvent("app_opened");
}
function clientConfig(p) {
  return { baseURL: p.baseURL, apiKey: p.apiKey };
}
function publikPage(url, path) {
  try {
    const u = new URL(String(url));
    return u.origin === new URL(ORIGIN).origin && u.pathname.startsWith(path) ? u.href : null;
  } catch {
    return null;
  }
}
function insideUrlOf(e) {
  return publikPage(e?.plan_embed_url, "/embed/plan/") ?? publikPage(e?.embed_url, "/embed/claim/");
}
function topUpUrlFrom402(body) {
  const e = body?.error;
  return { message: e?.message ?? "Not enough publik API balance.", url: e?.top_up_url ?? null, insideUrl: insideUrlOf(e) };
}
async function offerPlan(ui, body) {
  const key = process.env.PUBLIK_API_KEY || readCredential()?.key || "";
  const wallet = () => readWallet(key).then((r) => r.wallet, () => null);
  let w = await wallet();
  const a = await ask(ui, gateScreen("choose", w));
  if (a === "own_key") setChoice("own_key");
  if (a === "get_plan") {
    const t = topUpUrlFrom402(body), inside = t.insideUrl ?? insideUrlOf(w);
    if (inside && ui.signIn) await ui.signIn(inside);
    else ui.openUrl?.(t.url ?? w?.top_up_url ?? `${ORIGIN}/wallet`);
    w = await wallet();
  }
  if (a === "get_plan" || a === "connect") setChoice("publik");
  return { choice: readCredential()?.choice ?? null, wallet: w };
}
async function search(p, q, count = 10) {
  const res = await fetch(`${p.baseURL}/search`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${p.apiKey}` }, body: JSON.stringify({ q, count }) });
  const body = await res.json().catch(() => ({}));
  if (res.status === 402) return { results: [], ...topUpUrlFrom402(body) };
  if (!res.ok) throw new Error(body.error?.message ?? `publik API answered ${res.status}`);
  return { results: body.results ?? [] };
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  APP_SLUG,
  APP_VERSION,
  DEFAULT_BASE_URL,
  MODELS,
  USES_AI,
  clientConfig,
  credentialPath,
  ensureSignedIn,
  gateScreen,
  insideUrlOf,
  offerPlan,
  provision,
  readCredential,
  readWallet,
  resolveProvider,
  search,
  selfTest,
  setChoice,
  startTelemetry,
  terminalUI,
  topUpUrlFrom402
});
