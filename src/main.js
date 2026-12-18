// Glucose: shows FreeStyle Libre readings from LibreLinkUp on the BUSY Bar.
// Runs on the bar itself. LibreLinkUp has no public API: if Abbott changes it,
// LLU_VERSION is the first thing to check.
import manifest from "./appmeta/manifest.json";

const APP = manifest.id;
const SETTINGS_VERSION = 1;
const LLU_PRODUCT = "llu.android";
const LLU_VERSION = "4.16.0";
const LOCAL = "http://localhost/api/";

const MIN = 60 * 1000;
const DIM_AFTER = 7 * MIN; // the reading turns grey
const STALE_AFTER = 15 * MIN; // the reading is replaced by "---"
const REQUEST_TIMEOUT = 25 * 1000;
const REDRAW_EVERY = 30 * 1000;
// If the app hangs, the bar clears the drawing instead of keeping an old value.
const ELEMENT_TIMEOUT_S = 120;

const RED = "#FF2020FF";
const GREEN = "#20E060FF";
const AMBER = "#FFA000FF";
const GREY = "#707070FF";
const WHITE = "#FFFFFFFF";

const HOURS = [1, 3, 6, 12];

const TEXTS = {
  en: {
    trends: ["", "Falling fast", "Falling", "Steady", "Rising", "Rising fast"],
    connecting: "Connecting...", setup: "Set up at 10.0.4.20", offline: "No connection",
    wait: "Libre asks to wait", version: "Libre needs a newer app version", expired: "Session expired",
    server: "Libre error", invalid: "Invalid response", region: "Unknown region",
    terms: "Open LibreLinkUp and accept the terms", login: "Wrong email or password",
    nobody: "Nobody shares data with this account", person: "Person not found, check settings",
    empty: "No sensor readings", internal: "Internal error",
    now: "now", minutes: (n) => n + " min ago", hours: (n) => n + " h ago", in15: " in 15m",
    title: "Glucose", demo: "DEMO - fake data",
    levels: { L: "LOW", N: "OK", H: "HIGH" }, days: " days", ended: "Expired",
  },
  es: {
    trends: ["", "Bajando rapido", "Bajando", "Estable", "Subiendo", "Subiendo rapido"],
    connecting: "Conectando...", setup: "Configurar en 10.0.4.20", offline: "Sin conexion",
    wait: "Libre pide esperar", version: "Libre exige otra version", expired: "Sesion vencida",
    server: "Error de Libre", invalid: "Respuesta invalida", region: "Region desconocida",
    terms: "Abrir LibreLinkUp y aceptar los terminos", login: "Email o clave incorrectos",
    nobody: "Nadie comparte datos con esta cuenta", person: "Persona no encontrada, ver ajustes",
    empty: "Sensor sin lecturas", internal: "Error interno",
    now: "ahora", minutes: (n) => "hace " + n + " min", hours: (n) => "hace " + n + " h", in15: " en 15m",
    title: "Glucosa", demo: "DEMO - datos falsos",
    levels: { L: "BAJO", N: "OK", H: "ALTO" }, days: " dias", ended: "Vencido",
  },
};

const ARROWS = {
  1: ["...#...", "...#...", "...#...", "...#...", "#..#..#", ".#.#.#.", "..###..", "...#..."],
  2: [".......", "#......", ".#.....", "..#...#", "...#..#", "....#.#", ".....##", "..#####"],
  3: [".......", "...#...", "....#..", ".....#.", "#######", ".....#.", "....#..", "...#..."],
  4: ["..#####", ".....##", "....#.#", "...#..#", "..#...#", ".#.....", "#......", "......."],
  5: ["...#...", "..###..", ".#.#.#.", "#..#..#", "...#...", "...#...", "...#...", "...#..."],
};

// The sensor seen from the front: a disc with the filament in the middle.
const SENSOR_ICON = ["..#####..", ".#.....#.", "#.......#", "#..###..#", "#..###..#", "#..###..#", "#.......#", ".#.....#.", "..#####.."];

const DEFAULTS = { email: "", password: "", units: "mgdl", low: 70, high: 180, refresh_minutes: 2, sensor_days: 14, person: 1, language: "en", demo: false };
const DAY = 24 * 60 * MIN;

let settings = DEFAULTS;
let texts = TEXTS.en;
let session = null; // { email, person, region, token, accountId, expires, patientId, name }
let current = null; // { t, v, trend }
let history = []; // [{ t, v }] sorted by time
let sensor = null; // { start, warmup } in ms
let problem = "connecting"; // key in TEXTS, "" when all is well
let detail = "";
let hoursIndex = 1;
let failures = 0;
let halted = false; // needs the user: don't retry on our own
let polling = false;
let stopped = false;
let pollTimer, redrawTimer, saveTimer;

// ---------- SHA-256 (the bar's JS engine has no crypto) ----------

function sha256(ascii) {
  const K = [], H = [];
  const frac = (x) => ((x - Math.floor(x)) * 4294967296) | 0;
  for (let n = 2; K.length < 64; n++) {
    let prime = true;
    for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; }
    if (!prime) continue;
    if (H.length < 8) H.push(frac(Math.sqrt(n)));
    K.push(frac(Math.cbrt(n)));
  }
  const length = ascii.length;
  const words = new Array((((length + 8) >> 6) + 1) * 16).fill(0);
  for (let i = 0; i < length; i++) words[i >> 2] |= (ascii.charCodeAt(i) & 255) << (24 - (i % 4) * 8);
  words[length >> 2] |= 0x80 << (24 - (length % 4) * 8);
  words[words.length - 1] = length * 8;
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < words.length; off += 16) {
    const w = words.slice(off, off + 16);
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      if (i >= 16) {
        const x = w[i - 15], y = w[i - 2];
        w[i] = (w[i - 16] + (rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3)) + w[i - 7] + (rotr(y, 17) ^ rotr(y, 19) ^ (y >>> 10))) | 0;
      }
      const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    [a, b, c, d, e, f, g, h].forEach((v, i) => { H[i] = (H[i] + v) | 0; });
  }
  return H.map((v) => (v >>> 0).toString(16).padStart(8, "0")).join("");
}

// ---------- LibreLinkUp ----------

// key: entry in TEXTS. halt: retrying is pointless until the user does something.
function fail(key, options) {
  return Object.assign(new Error(key), { key }, options);
}

async function llu(region, path, body) {
  const headers = {
    product: LLU_PRODUCT,
    version: LLU_VERSION,
    accept: "application/json",
    "content-type": "application/json",
    "cache-control": "no-cache",
  };
  if (!body && session) {
    headers.authorization = "Bearer " + session.token;
    headers["account-id"] = session.accountId;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
  let status, text, retryAfter;
  try {
    const res = await fetch("https://api" + (region ? "-" + region : "") + ".libreview.io" + path, {
      method: body ? "POST" : "GET",
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    status = res.status;
    retryAfter = Number(res.headers.get("retry-after"));
    text = await res.text();
  } catch (e) {
    throw fail("offline");
  } finally {
    clearTimeout(timer);
  }
  let json = null;
  try { json = JSON.parse(text); } catch (e) { /* reported below */ }
  if (status === 429 || (json && json.status === 429)) {
    const lockout = json && json.data && json.data.data && Number(json.data.data.lockout);
    throw fail("wait", { waitMs: Math.max(retryAfter || 0, lockout || 0, 300) * 1000 });
  }
  if (json && json.status === 920) throw fail("version", { halt: true });
  if (status === 401) throw fail("expired", { expired: true });
  if (status < 200 || status >= 300) throw fail("server", { detail: " " + status });
  if (!json) throw fail("invalid");
  return json;
}

async function login() {
  let region = "";
  for (let hop = 0; hop < 3; hop++) {
    const res = await llu(region, "/llu/auth/login", { email: settings.email, password: settings.password });
    const data = res.data || {};
    if (data.redirect) {
      const next = String(data.region || "").toLowerCase();
      if (!/^[a-z0-9]{2,4}$/.test(next)) throw fail("region", { halt: true });
      region = next;
      continue;
    }
    if (res.status === 4 || (data.step && data.step.type)) throw fail("terms", { halt: true });
    const token = data.authTicket && data.authTicket.token;
    const id = data.user && data.user.id;
    if (!token || !id) throw fail("login", { halt: true });
    session = {
      email: settings.email,
      person: settings.person,
      region,
      token,
      accountId: sha256(id),
      expires: Number(data.authTicket.expires) * 1000 || 0,
      patientId: "",
      name: "",
    };
    return;
  }
  throw fail("region", { halt: true });
}

// "12/16/2026 8:14:19 PM" in UTC
function parseUtc(text) {
  const m = /^(\d+)\/(\d+)\/(\d+) (\d+):(\d+):(\d+) (AM|PM)$/i.exec(String(text || ""));
  if (!m) return NaN;
  const hour = (Number(m[4]) % 12) + (m[7].toUpperCase() === "PM" ? 12 : 0);
  return Date.UTC(Number(m[3]), m[1] - 1, Number(m[2]), hour, Number(m[5]), Number(m[6]));
}

function parseReading(item) {
  if (!item) return null;
  const t = parseUtc(item.FactoryTimestamp);
  const v = Number(item.ValueInMgPerDl);
  if (!isFinite(t) || !isFinite(v) || v <= 0) return null;
  return { t, v, trend: ARROWS[item.TrendArrow] ? item.TrendArrow : 0 };
}

async function readGlucose() {
  if (!session.patientId) {
    const list = (await llu(session.region, "/llu/connections")).data;
    if (!Array.isArray(list) || list.length === 0) throw fail("nobody", { halt: true });
    // Never fall back to someone else: that would show another person's glucose.
    const person = list[settings.person - 1];
    if (!person) throw fail("person", { halt: true });
    session.patientId = String(person.patientId);
    session.name = String(person.firstName || "");
    localStorage.setItem("session", JSON.stringify(session));
  }
  const data = (await llu(session.region, "/llu/connections/" + encodeURIComponent(session.patientId) + "/graph")).data || {};
  const connection = data.connection || {};
  // a: activation (seconds), w: warm-up minutes.
  const found = [connection.sensor].concat((data.activeSensors || []).map((x) => x && x.sensor))
    .filter((x) => x && Number(x.a) > 0)
    .sort((x, y) => y.a - x.a)[0];
  sensor = found ? { start: Number(found.a) * 1000, warmup: (Number(found.w) || 0) * MIN } : null;
  const latest = [connection.glucoseMeasurement, connection.glucoseItem]
    .map(parseReading)
    .filter(Boolean)
    .sort((a, b) => b.t - a.t)[0];
  if (!latest) throw fail("empty");
  const points = (data.graphData || []).map(parseReading).filter((p) => p && p.t < latest.t);
  points.push(latest);
  history = points.sort((a, b) => a.t - b.t);
  current = latest;
}

function readDemo() {
  const now = Date.now();
  history = [];
  for (let m = 12 * 60; m >= 0; m -= 5) {
    const t = now - m * MIN;
    const x = t / (60 * MIN);
    history.push({ t, v: Math.round(135 + 62 * Math.sin(x * 1.7) + 24 * Math.sin(x * 4.1)) });
  }
  sensor = { start: now - 4.3 * DAY, warmup: 60 * MIN };
  const slope = history[history.length - 1].v - history[history.length - 4].v;
  const trend = slope > 30 ? 5 : slope > 12 ? 4 : slope < -30 ? 1 : slope < -12 ? 2 : 3;
  current = Object.assign({ trend }, history[history.length - 1]);
}

async function poll() {
  if (polling || stopped) return;
  polling = true;
  if (pollTimer !== undefined) clearTimeout(pollTimer);
  pollTimer = undefined;
  halted = false;
  let wait = settings.refresh_minutes * MIN;
  try {
    if (settings.demo) {
      readDemo();
    } else if (!settings.email || !settings.password) {
      throw fail("setup", { halt: true });
    } else {
      if (!session || (session.expires && session.expires < Date.now())) await login();
      try {
        await readGlucose();
      } catch (e) {
        if (!e.expired) throw e;
        await login(); // one new login per poll at most, so the account doesn't get locked
        await readGlucose();
      }
    }
    problem = "";
    detail = "";
    failures = 0;
  } catch (e) {
    failures++;
    problem = e.key || "internal";
    detail = e.detail || "";
    halted = !!e.halt;
    if (e.expired) session = null;
    wait = Math.max(wait, e.waitMs || 0, Math.min(failures, 15) * MIN);
    console.error(APP + ": " + (e.key ? e.key + detail : String(e)));
  }
  polling = false;
  if (stopped) return;
  if (!halted) pollTimer = setTimeout(poll, wait);
  draw();
}

// ---------- Screen ----------

// The fonts are ASCII only, and the engine has no String.normalize.
const ACCENTED = "áéíóúüñÁÉÍÓÚÜÑ", PLAIN = "aeiouunAEIOUUN";
const ascii = (text) =>
  String(text).replace(/[^\x20-\x7E]/g, (c) => PLAIN[ACCENTED.indexOf(c)] || "") || " ";

function colorKey(v) {
  return v < settings.low ? "L" : v > settings.high ? "H" : "N";
}

function format(v) {
  if (v < 40) return "LO";
  if (v > 500) return "HI";
  return settings.units === "mmol" ? (v / 18.018).toFixed(1) : String(Math.round(v));
}

function xpm(rows, colors) {
  const keys = Object.keys(colors);
  return ["! XPM2", rows[0].length + " " + rows.length + " " + keys.length + " 1"]
    .concat(keys.map((k) => k + " c " + colors[k]), rows)
    .join("\n");
}

const blank = (w, h) => Array.from({ length: h }, () => ".".repeat(w));

// Value at time t, interpolating only between readings that are close together.
function valueAt(t) {
  for (let i = history.length - 1; i > 0; i--) {
    const a = history[i - 1], b = history[i];
    if (t > b.t) return null;
    if (t >= a.t) return b.t - a.t > 25 * MIN ? null : a.v + ((b.v - a.v) * (t - a.t)) / (b.t - a.t || 1);
  }
  return null;
}

function graph(w, h, now) {
  const grid = blank(w, h).map((row) => row.split(""));
  const span = HOURS[hoursIndex] * 60 * MIN;
  const values = [];
  for (let x = 0; x < w; x++) values.push(valueAt(now - span + (span * x) / (w - 1)));
  // The last reading can be a few minutes old: extend it to the edge.
  for (let x = w - 1; x >= 0 && values[x] === null && current; x--) {
    if (now - span + (span * x) / (w - 1) < current.t || now - current.t > STALE_AFTER) break;
    values[x] = current.v;
  }
  const known = values.filter((v) => v !== null);
  const min = Math.min(settings.low - 15, ...known);
  const max = Math.max(settings.high + 20, ...known);
  const y = (v) => Math.round(((max - v) / (max - min)) * (h - 1));
  for (let x = 0; x < w; x += 3) {
    grid[y(settings.low)][x] = "-";
    grid[y(settings.high)][x] = "-";
  }
  values.forEach((v, x) => {
    if (v === null) return;
    const previous = x > 0 && values[x - 1] !== null ? values[x - 1] : v;
    let from = y(previous), to = y(v);
    if (from < to) from++;
    if (from > to) from--;
    for (let row = Math.min(from, to); row <= Math.max(from, to); row++) grid[row][x] = colorKey(v);
  });
  return { rows: grid.map((row) => row.join("")), y };
}

// short: 3 letters for the front display.
function sensorText(now, short) {
  if (!sensor) return " ";
  const end = sensor.start + (Number(settings.sensor_days) || 14) * DAY;
  if (now < sensor.start + sensor.warmup) return Math.ceil((sensor.start + sensor.warmup - now) / MIN) + (short ? "m" : " min");
  const left = end - now;
  if (left <= 0) return short ? "0d" : texts.ended;
  if (left < 2 * DAY) return Math.floor(left / (60 * MIN)) + (short ? "h" : " h");
  return Math.floor(left / DAY) + (short ? "d" : texts.days);
}

function delta() {
  const before = valueAt(current.t - 15 * MIN);
  if (before === null) return "";
  const d = current.v - before;
  const text = settings.units === "mmol" ? (d / 18.018).toFixed(1) : String(Math.round(d));
  return (d >= 0 ? "+" : "") + text + texts.in15;
}

function frame(now) {
  const age = current ? now - current.t : Infinity;
  const usable = age > -5 * MIN && age < STALE_AFTER;
  const fresh = usable && age < DIM_AFTER;
  const key = usable ? colorKey(current.v) : "";
  const color = fresh ? { L: RED, N: GREEN, H: AMBER }[key] : GREY;
  const arrow = (fresh && ARROWS[current.trend]) || blank(7, 8);
  const minutes = Math.max(0, Math.round(age / MIN));
  const value = usable ? format(current.v) : "---";
  const frontColors = { ".": "none", "-": "#303030", L: RED.slice(0, 7), N: GREEN.slice(0, 7), H: AMBER.slice(0, 7) };
  const backColors = { ".": "none", "-": "#666666", L: "#FFFFFF", N: "#FFFFFF", H: "#FFFFFF" };

  const text = (id, display, value, font, x, y, color, more) =>
    Object.assign({ id, type: "text", display, text: ascii(value), font, x, y, align: "top_left", color: color || WHITE, timeout: ELEMENT_TIMEOUT_S }, more);
  const bitmap = (id, display, rows, colors, x, y) =>
    ({ id, type: "xpmbitmap", display, data: xpm(rows, colors), x, y, align: "top_left", timeout: ELEMENT_TIMEOUT_S });

  // Always send the same ids, so nothing old stays on screen.
  const status = problem ? texts[problem] + detail : "";
  const message = current ? " " : status || " ";
  const ageText = minutes < 1 ? texts.now : minutes < 120 ? texts.minutes(minutes) : texts.hours(Math.round(minutes / 60));
  // Back: graph on the left; on the right, the range pill and the sensor.
  const G = { x: 0, y: 35, w: 94, h: 34 };
  const back = current ? graph(G.w, G.h, now) : null;
  const level = texts.levels[key];
  const alarm = key === "L" || key === "H";
  const label = (id, v) => text(id, "back", back ? format(v) : " ", "tiny", G.x + G.w + 2, back ? G.y + back.y(v) : 0, WHITE, { align: "mid_left" });
  const pill = { x: 113, y: 36, w: 34, h: 13 };
  const name = settings.demo ? texts.demo : session && session.name ? session.name : texts.title;
  return [
    text("value", "front", current ? value : " ", "extra_large", 27, 1, color, { align: "top_right" }),
    bitmap("arrow", "front", arrow, { ".": "none", "#": color.slice(0, 7) }, 29, 4),
    bitmap("graph", "front", current ? graph(15, 16, now).rows : blank(15, 16), frontColors, 38, 0),
    text("level", "front", level || " ", "tiny", 63, 1, color, { align: "top_mid" }),
    text("sensor", "front", current ? sensorText(now, true) : " ", "tiny", 63, 9, WHITE, { align: "top_mid" }),
    text("message", "front", message, "normal", 1, 4, WHITE, { width: 70, scroll_rate: 1500, scroll_start_delay: 1500, scroll_repeat_delay: 1500 }),

    text("demo", "front", settings.demo ? "DEMO" : " ", "tiny", 45, 5, WHITE, { align: "top_mid", z_index: 10 }),
    text("b_name", "back", name.slice(0, 24), "small", 0, 0),
    text("b_value", "back", current ? value : " ", "extra_large", 0, 10),
    text("b_units", "back", current ? (settings.units === "mmol" ? "mmol/L" : "mg/dL") : " ", "small", 34, 14),
    text("b_trend", "back", fresh ? texts.trends[current.trend] || " " : " ", "small", 66, 14),
    text("b_age", "back", current ? ageText + (fresh ? "   " + delta() : "") : " ", "small", 0, 25),
    bitmap("b_graph", "back", back ? back.rows : blank(G.w, G.h), backColors, G.x, G.y),
    label("b_high", settings.high),
    label("b_low", settings.low),
    { id: "b_pill", type: "rectangle", display: "back", x: pill.x, y: pill.y, width: pill.w, height: pill.h, radius: 4,
      fill: level && alarm ? "solid" : "none", fill_colors: [WHITE], border_width: level ? 1 : 0, border_color: WHITE,
      align: "top_left", z_index: 1, timeout: ELEMENT_TIMEOUT_S },
    text("b_level", "back", level || " ", "small", pill.x + pill.w / 2, pill.y + 3, alarm ? "#000000FF" : WHITE, { align: "top_mid", z_index: 20 }),
    bitmap("b_sensor", "back", sensor ? SENSOR_ICON : blank(9, 9), { ".": "none", "#": "#FFFFFF" }, pill.x, 57),
    text("b_days", "back", sensorText(now), "small", pill.x + 11, 58),
    text("b_status", "back", status || HOURS[hoursIndex] + " h", "small", 0, 72),
  ];
}

let drawing = false, dirty = false;

async function draw() {
  if (stopped) return;
  if (drawing) { dirty = true; return; }
  drawing = true;
  do {
    dirty = false;
    try {
      const res = await fetch(LOCAL + "display/draw", {
        method: "POST",
        body: JSON.stringify({ application_name: APP, priority: 50, elements: frame(Date.now()) }),
      });
      // 409: a BUSY session is running; the next redraw tries again.
      if (!res.ok && res.status !== 409) console.error(APP + ": draw " + res.status + " " + (await res.text()));
    } catch (e) {
      console.error(APP + ": draw " + String(e));
    }
  } while (dirty && !stopped);
  drawing = false;
}

// ---------- App ----------

async function loadSettings() {
  try {
    const res = await fetch(LOCAL + "apps/settings?app_id=" + APP);
    const doc = await res.json();
    if (doc.version === SETTINGS_VERSION) settings = Object.assign({}, DEFAULTS, doc.values);
    settings.email = settings.email.trim();
    texts = TEXTS[settings.language] || TEXTS.en;
  } catch (e) {
    console.error(APP + ": settings " + String(e));
  }
}

function restore() {
  const saved = HOURS.indexOf(Number(localStorage.getItem("hours")));
  if (saved >= 0) hoursIndex = saved;
  try {
    const s = JSON.parse(localStorage.getItem("session") || "null");
    if (s && s.email === settings.email && s.person === settings.person && s.token) session = s;
    else if (s) localStorage.setItem("session", "null"); // other account or person: forget it
  } catch (e) { /* log in again */ }
}

function saveHours() {
  saveTimer = undefined;
  localStorage.setItem("hours", String(HOURS[hoursIndex]));
}

const unbind = listen("input", (event) => {
  if (stopped) return;
  if (event.key === "encoder") {
    const next = Math.min(HOURS.length - 1, Math.max(0, hoursIndex + event.delta));
    if (next === hoursIndex) return;
    hoursIndex = next;
    if (saveTimer !== undefined) clearTimeout(saveTimer);
    saveTimer = setTimeout(saveHours, 3000);
    draw();
  } else if (event.key === "ok" && event.action === "short") {
    // When Libre asks to wait, don't insist.
    if (problem !== "wait") poll();
  } else if (event.key === "back" && event.action === "short") {
    stopped = true;
    if (pollTimer !== undefined) clearTimeout(pollTimer);
    if (redrawTimer !== undefined) clearInterval(redrawTimer);
    if (saveTimer !== undefined) { clearTimeout(saveTimer); saveHours(); }
    setTimeout(unbind, 0);
  }
});

(async () => {
  await loadSettings();
  restore();
  if (stopped) return;
  draw();
  redrawTimer = setInterval(draw, REDRAW_EVERY);
  poll();
})();
