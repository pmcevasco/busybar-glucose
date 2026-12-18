// Runs the built app against a fake BUSY Bar and a fake LibreLinkUp.  npm run build && npm test
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import fs from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";

const path = (p) => new URL("../" + p, import.meta.url);
const { id } = JSON.parse(fs.readFileSync(path("src/appmeta/manifest.json"), "utf8"));
const SRC = execFileSync("tar", ["-xzOf", `dist/${id}.tgz`, `${id}/scripts/main.js`], { cwd: path("."), encoding: "utf8" });
const USER = "0f3c2d1e-1111-2222-3333-444455556666";
const HASH = createHash("sha256").update(USER).digest("hex");
const stamp = (t) => {
  const d = new Date(t), h = d.getUTCHours();
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}/${d.getUTCFullYear()} ${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, "0")}:${String(d.getUTCSeconds()).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
const reading = (minAgo, v, TrendArrow) => ({ FactoryTimestamp: stamp(Date.now() - minAgo * 60000), ValueInMgPerDl: v, TrendArrow });

const DAY = 86400000;
async function run({ values = {}, llu = {}, store = {}, minAgo = 1, v = 123, trend = 4, activated = 3.5 * DAY } = {}) {
  const calls = [], frames = [], timers = new Set();
  let handler, unbound = false;
  const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers });
  const fetch = async (url, o = {}) => {
    const u = new URL(url);
    if (u.hostname === "localhost") {
      if (u.pathname.endsWith("/settings")) return json({ version: 1, values: { email: "a@b.c", password: "x", units: "mgdl", low: 70, high: 180, refresh_minutes: 2, demo: false, ...values } });
      const b = JSON.parse(o.body);
      for (const e of b.elements) {
        if (e.type === "text") assert.match(e.text, /^[\x20-\x7E]+$/);
        else if (e.type === "rectangle") assert.ok(e.width > 0 && e.height > 0 && e.x + e.width <= 148);
        else {
          const [w, h, n] = e.data.split("\n")[1].split(" ").map(Number), rows = e.data.split("\n").slice(2 + n);
          assert.equal(rows.length, h);
          assert.ok(rows.every((r) => r.length === w));
        }
      }
      frames.push(Object.fromEntries(b.elements.map((e) => [e.id, e])));
      return json({ result: "OK" });
    }
    calls.push({ host: u.hostname, path: u.pathname, headers: o.headers });
    const custom = llu[u.pathname]?.(u, calls, json);
    if (custom) return custom;
    if (u.pathname === "/llu/auth/login")
      return u.hostname === "api.libreview.io"
        ? json({ status: 0, data: { redirect: true, region: "la" } })
        : json({ status: 0, data: { user: { id: USER }, authTicket: { token: "TOK", expires: Date.now() / 1000 + 9999 } } });
    if (u.pathname === "/llu/connections") return json({ status: 0, data: [{ patientId: "p1", firstName: "José" }] });
    const sensor = { sn: "X", a: Math.floor((Date.now() - activated) / 1000), w: 60, pt: 3 };
    return json({ status: 0, data: { connection: { glucoseMeasurement: reading(minAgo, v, trend), sensor }, activeSensors: [{ sensor }], graphData: Array.from({ length: 48 }, (_, i) => reading(minAgo + 15 * (i + 1), 110)) } });
  };
  const ctx = {
    fetch, AbortController, console: { log() {}, error() {} },
    localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, x) => { store[k] = x; } },
    listen: (_, f) => { handler = f; return () => { unbound = true; }; },
    setTimeout: (f, ms) => { const t = { f, ms }; timers.add(t); if (!ms) setImmediate(f); return t; },
    clearTimeout: (t) => timers.delete(t),
    setInterval: (f, ms) => { const t = { f, ms }; timers.add(t); return t; },
    clearInterval: (t) => timers.delete(t),
  };
  vm.runInNewContext("delete String.prototype.normalize;" + SRC, ctx); // missing on the bar
  const settle = () => new Promise((r) => setTimeout(r, 40));
  await settle();
  return { calls, store, timers, settle, last: () => frames.at(-1), press: async (e) => { handler(e); await settle(); }, unbound: () => unbound };
}

test("logs in, follows the region and shows the reading", async () => {
  const a = await run();
  assert.deepEqual(a.calls.map((c) => c.host + c.path), [
    "api.libreview.io/llu/auth/login", "api-la.libreview.io/llu/auth/login",
    "api-la.libreview.io/llu/connections", "api-la.libreview.io/llu/connections/p1/graph"]);
  assert.equal(a.calls[2].headers["account-id"], HASH);
  assert.equal(a.calls[2].headers.authorization, "Bearer TOK");
  assert.equal(a.last().value.text, "123");
  assert.equal(a.last().value.color, "#20E060FF");
  assert.equal(a.last().b_trend.text, "Rising");
  assert.match(a.last().b_age.text, /^1 min ago {3}\+13 in 15m$/);
  assert.equal(a.last().b_name.text, "Jose");
  assert.ok([...a.timers].some((t) => t.ms === 120000));
});
test("reuses the saved session", async () => {
  const { store } = await run();
  const b = await run({ store });
  assert.deepEqual(b.calls.map((c) => c.path), ["/llu/connections/p1/graph"]);
});
test("colours and units", async () => {
  assert.equal((await run({ v: 62 })).last().value.color, "#FF2020FF");
  assert.equal((await run({ v: 70 })).last().value.color, "#20E060FF");
  assert.equal((await run({ v: 240 })).last().value.color, "#FFA000FF");
  assert.equal((await run({ v: 100, values: { units: "mmol" } })).last().value.text, "5.6");
});
test("an old reading never looks current", async () => {
  const dim = await run({ minAgo: 10 });
  assert.equal(dim.last().value.color, "#707070FF");
  assert.ok(!dim.last().arrow.data.split("\n").slice(4).join("").includes("#"));
  const stale = await run({ minAgo: 40 });
  assert.equal(stale.last().value.text, "---");
  assert.equal(stale.last().b_age.text, "40 min ago");
});
test("wrong password: says so and does not retry", async () => {
  const a = await run({ llu: { "/llu/auth/login": (u, c, json) => json({ status: 2, error: { message: "notAuthenticated" } }) } });
  assert.equal(a.calls.length, 1);
  assert.equal(a.last().message.text, "Wrong email or password");
  assert.ok(![...a.timers].some((t) => t.ms >= 60000));
});
test("does not call Libre until set up", async () => {
  const a = await run({ values: { email: "" } });
  assert.equal(a.calls.length, 0);
  assert.match(a.last().message.text, /Set up/);
});
test("429: waits, and OK does not insist", async () => {
  const a = await run({ llu: { "/llu/connections": (u, c, json) => json({}, 429, { "retry-after": "900" }) } });
  assert.ok([...a.timers].some((t) => t.ms === 900000));
  const n = a.calls.length;
  await a.press({ key: "ok", action: "short" });
  assert.equal(a.calls.length, n);
});
test("expired token: one new login", async () => {
  const a = await run({ llu: { "/llu/connections/p1/graph": (u, c, json) => json({}, 401) } });
  assert.equal(a.calls.filter((c) => c.path.endsWith("/login") && c.host !== "api.libreview.io").length, 2);
  assert.equal(a.last().message.text, "Session expired");
});
test("a malicious region cannot change the server", async () => {
  const a = await run({ llu: { "/llu/auth/login": (u, c, json) => json({ status: 0, data: { redirect: true, region: "x.evil.com/" } }) } });
  assert.equal(a.calls.length, 1);
});
test("demo, wheel and exit", async () => {
  const a = await run({ values: { demo: true } });
  assert.equal(a.calls.length, 0);
  assert.match(a.last().b_name.text, /DEMO/);
  assert.equal(a.last().demo.text, "DEMO");
  await a.press({ key: "encoder", action: "clockwise", delta: 1 });
  assert.match(a.last().b_status.text, /^6 h/);
  await a.press({ key: "back", action: "short" });
  assert.ok(a.unbound());
  assert.equal(a.timers.size, 1); // only setTimeout(unbind, 0), already run
  assert.equal(a.store.hours, "6");
});
test("clearing the email deletes the saved session", async () => {
  const { store } = await run();
  assert.match(store.session, /TOK/);
  await run({ store, values: { email: "", password: "" } });
  assert.equal(store.session, "null");
});
test("Spanish", async () => {
  assert.equal((await run({ values: { language: "es" } })).last().b_trend.text, "Subiendo");
});
test("shows the chosen person, and never someone else", async () => {
  const list = (u, c, json) => json({ status: 0, data: [{ patientId: "p1", firstName: "Ana" }, { patientId: "p2", firstName: "Leo" }] });
  const llu = { "/llu/connections": list }, store = {};
  const b = await run({ store, llu, values: { person: 2 } });
  assert.equal(b.last().b_name.text, "Leo");
  assert.ok(b.calls.at(-1).path.includes("/p2/"));
  const a = await run({ store, llu, values: { person: 1 } });
  assert.equal(a.last().b_name.text, "Ana");
  const none = await run({ llu, values: { person: 3 } });
  assert.match(none.last().message.text, /Person not found/);
  assert.equal(none.last().value.text, " ");
});
test("every error has a text in both languages", () => {
  const src = fs.readFileSync(path("src/main.js"), "utf8");
  const keys = [...new Set([...src.matchAll(/fail\("(\w+)"/g)].map((m) => m[1]))].concat("internal", "connecting");
  assert.ok(keys.length >= 12);
  for (const k of keys) assert.equal(src.match(new RegExp(`\\b${k}: "`, "g"))?.length, 2, k);
});
test("range pill, range labels and sensor days", async () => {
  const ok = (await run()).last();
  assert.equal(ok.b_level.text, "OK");
  assert.equal(ok.b_pill.fill, "none");
  assert.equal(ok.level.text, "OK");
  assert.equal(ok.b_high.text, "180");
  assert.equal(ok.b_low.text, "70");
  assert.ok(ok.b_high.y < ok.b_low.y);
  assert.equal(ok.b_days.text, "10 days");
  assert.equal(ok.sensor.text, "10d");
  const high = (await run({ v: 250, values: { language: "es", sensor_days: 15 } })).last();
  assert.equal(high.b_level.text, "ALTO");
  assert.equal(high.level.text, "ALTO");
  assert.equal(high.b_pill.fill, "solid");
  assert.equal(high.b_days.text, "11 dias");
  assert.equal((await run({ v: 55 })).last().b_level.text, "LOW");
  assert.equal((await run({ activated: 12.95 * DAY })).last().b_days.text, "25 h");
  assert.equal((await run({ activated: 15 * DAY })).last().b_days.text, "Expired");
  const warming = (await run({ activated: 20 * 60000 })).last();
  assert.equal(warming.b_days.text, "40 min");
  assert.equal(warming.sensor.text, "40m");
});
test("no sensor data: nothing about the sensor", async () => {
  const graph = (u, c, json) => json({ status: 0, data: { connection: { glucoseMeasurement: reading(1, 120, 3) } } });
  const a = (await run({ llu: { "/llu/connections/p1/graph": graph } })).last();
  assert.equal(a.b_days.text, " ");
  assert.equal(a.sensor.text, " ");
  assert.equal(a.b_level.text, "OK");
});
