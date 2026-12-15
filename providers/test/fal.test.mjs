// node --test providers/test/fal.test.mjs : mocked fetch, no network, no real key.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createProvider } from "../fal.mjs";
import { ledgerTotal } from "../contract.mjs";

const KEY = "testid0000:testsecret0000";
const SCRIPT = "Hello clay world, [excited] look up!";

function tmpVideo() { return fs.mkdtempSync(path.join(os.tmpdir(), "dstudio-test-")); }

// Character-level timestamps for "Hello clay world, look up!" (the tag is not spoken).
function charTimestamps() {
  const spoken = "Hello clay world, look up!";
  return spoken.split("").map((c, i) => ({ character: c, start: i * 0.1, end: i * 0.1 + 0.1 }));
}
const wordTimestamps = () => [
  { text: "Hello", start: 0, end: 0.4 }, { text: " ", start: 0.4, end: 0.5 },
  { text: "clay", start: 0.5, end: 0.9 }, { text: "world,", start: 1.0, end: 1.6 },
  { text: "look", start: 1.8, end: 2.1 }, { text: "up!", start: 2.1, end: 2.6 },
];

/** A fetch mock: routes by URL, records every call. */
function mockFetch(timestamps) {
  const calls = [];
  const json = (o) => ({ ok: true, status: 200, json: async () => o, text: async () => JSON.stringify(o) });
  const bin = (s) => ({ ok: true, status: 200, arrayBuffer: async () => new TextEncoder().encode(s).buffer });
  const f = async (url, init = {}) => {
    calls.push({ url, init });
    if (url.startsWith("https://fal.run/elevenlabs/tts")) return json({ audio: { url: "https://cdn.test/vo.mp3" }, timestamps });
    if (url.startsWith("https://fal.run/fal-ai/bytedance")) return json({ images: [{ url: "https://cdn.test/i.png" }] });
    if (url.startsWith("https://queue.fal.run/")) return json({ request_id: "r1", status_url: "https://queue.test/s", response_url: "https://queue.test/r" });
    if (url === "https://queue.test/s") return json({ status: "COMPLETED" });
    if (url === "https://queue.test/r") return json({ audio: { url: "https://cdn.test/m.mp3" } });
    if (url.startsWith("https://cdn.test/")) return bin(`bytes of ${url}`);
    throw new Error(`unexpected url ${url}`);
  };
  f.calls = calls;
  f.falCalls = () => calls.filter((c) => !c.url.startsWith("https://cdn.test/"));
  return f;
}

const provider = (videoDir, fetch, extra = {}) =>
  createProvider({ videoDir, fetch, key: KEY, probeDuration: () => 2.6, pollMs: 1, ...extra });

test("voice with character-level timestamps writes vo.mp3 and words.json", async () => {
  const dir = tmpVideo();
  const fetch = mockFetch(charTimestamps());
  const r = await provider(dir, fetch).voice({ text: SCRIPT, voice: "Chris", language: "en" });
  const words = JSON.parse(fs.readFileSync(r.files.words, "utf8"));
  assert.deepEqual(words.map((w) => w.w), ["Hello", "clay", "world,", "look", "up!"]);
  assert.equal(words[0].s, 0);
  assert.equal(words[1].s, 0.6);
  assert.equal(r.meta.level, "char");
  assert.ok(fs.existsSync(path.join(dir, "vo.mp3")));
  const call = fetch.falCalls()[0];
  assert.equal(call.init.headers.Authorization, `Key ${KEY}`);
  assert.equal(JSON.parse(call.init.body).timestamps, true);
});

test("voice with word-level timestamps", async () => {
  const dir = tmpVideo();
  const r = await provider(dir, mockFetch(wordTimestamps())).voice({ text: SCRIPT });
  const words = JSON.parse(fs.readFileSync(r.files.words, "utf8"));
  assert.equal(r.meta.level, "word");
  assert.deepEqual(words, [
    { w: "Hello", s: 0, e: 0.4 }, { w: "clay", s: 0.5, e: 0.9 }, { w: "world,", s: 1, e: 1.6 },
    { w: "look", s: 1.8, e: 2.1 }, { w: "up!", s: 2.1, e: 2.6 },
  ]);
});

test("voice throws when the word count does not match the script", async () => {
  const dir = tmpVideo();
  const p = provider(dir, mockFetch(wordTimestamps().slice(0, 5)));
  await assert.rejects(p.voice({ text: SCRIPT }), /4 words, the script has 5/);
});

test("voice throws when the times go backwards or miss the audio", async () => {
  const back = wordTimestamps();
  back[3] = { text: "world,", start: 0.2, end: 1.6 };
  await assert.rejects(provider(tmpVideo(), mockFetch(back)).voice({ text: SCRIPT }), /backwards/);
  const p = createProvider({ videoDir: tmpVideo(), fetch: mockFetch(wordTimestamps()), key: KEY, probeDuration: () => 9 });
  await assert.rejects(p.voice({ text: SCRIPT }), /audio is 9.00s/);
});

test("a cache hit costs $0 and makes no call", async () => {
  const dir = tmpVideo();
  const fetch = mockFetch(wordTimestamps());
  const first = await provider(dir, fetch).voice({ text: SCRIPT });
  const n = fetch.calls.length;
  const again = await provider(dir, fetch).voice({ text: SCRIPT });
  assert.equal(first.cached, false);
  assert.ok(first.usd > 0);
  assert.equal(again.cached, true);
  assert.equal(again.usd, 0);
  assert.equal(fetch.calls.length, n, "no network call on a cache hit");
});

test("cost cap: music at $0.60 is refused under a $0.50 cap, with no call", async () => {
  const dir = tmpVideo();
  const fetch = mockFetch([]);
  const p = provider(dir, fetch, { capUsd: 0.5 });
  await assert.rejects(p.music({ prompt: "warm folk", seconds: 30 }), /cost cap/);
  assert.equal(fetch.calls.length, 0);
  const ok = provider(dir, fetch, { capUsd: 1 });
  const r = await ok.music({ prompt: "warm folk", seconds: 30 });
  assert.equal(r.usd, 0.6);
  await assert.rejects(ok.music({ prompt: "brass band", seconds: 60 }), /\$0\.60 of the \$1\.00 cap/);
});

test("ledger rows record provider, model, job, hash, usd and cached", async () => {
  const dir = tmpVideo();
  const fetch = mockFetch(wordTimestamps());
  const p = provider(dir, fetch);
  await p.voice({ text: SCRIPT });
  await p.voice({ text: SCRIPT });
  await p.image({ prompt: "clay village", cheap: true });
  const rows = fs.readFileSync(path.join(dir, "cost.csv"), "utf8").trim().split("\n");
  assert.equal(rows[0], "time,provider,model,job,inputs_hash,usd,cached");
  const cells = rows.slice(1).map((r) => r.split(","));
  assert.equal(cells.length, 3);
  assert.deepEqual(cells.map((c) => [c[1], c[2], c[3], c[6]]), [
    ["fal", "elevenlabs/tts/eleven-v4", "voice", "0"],
    ["fal", "elevenlabs/tts/eleven-v4", "voice", "1"],
    ["fal", "fal-ai/bytedance/seedream/v4.5/text-to-image", "image", "0"],
  ]);
  assert.match(cells[0][4], /^[0-9a-f]{64}$/);
  assert.equal(cells[0][4], cells[1][4]);
  assert.equal(Number(cells[1][5]), 0);
  const voiceUsd = (SCRIPT.length / 1000) * 0.08;
  assert.ok(Math.abs(ledgerTotal(dir) - (voiceUsd + 0.04)) < 1e-3);
  assert.ok(!fs.readFileSync(path.join(dir, "cost.csv"), "utf8").includes("testsecret"), "key never in the ledger");
});
