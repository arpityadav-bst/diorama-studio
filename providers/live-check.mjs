// Live check, PAID: one voice call (about 120 characters, with timestamps) and one cheap image call through fal.mjs,
// into a scratch video folder. Run by hand only, after the user's go-ahead: node providers/live-check.mjs
// Expected cost about $0.05. The cap for this folder is $0.50.
// --audio instead runs one 20 s instrumental music call and one 3 s sound effect (about $0.61; cap $1.00).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createProvider } from "./fal.mjs";
import { ledgerTotal } from "./contract.mjs";

const videoDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".scratch", "live-check");
fs.mkdirSync(videoDir, { recursive: true });
const fal = createProvider({ videoDir, capUsd: process.argv.includes("--audio") ? 1 : 0.5 });
if (process.argv.includes("--audio")) {
  const m = await fal.music({ prompt: "gentle acoustic guitar and soft piano, warm, hopeful, for a short how-to film", seconds: 20 });
  console.log(`music ok: ${m.files.music}, cached=${m.cached}, $${m.usd.toFixed(4)}`);
  const x = await fal.sfx({ text: "a wooden door creaks open", seconds: 3 });
  console.log(`sfx ok: ${x.files.sfx}, cached=${x.cached}, $${x.usd.toFixed(4)}`);
  console.log(`ledger total for ${videoDir}: $${ledgerTotal(videoDir).toFixed(4)}`);
  process.exit(0);
}

const text = "A tiny clay village wakes up at dawn. The baker lights his oven, and the smell of fresh bread drifts down the hill.";
const v = await fal.voice({ text, voice: "Chris", language: "en" });
const words = JSON.parse(fs.readFileSync(v.files.words, "utf8"));
console.log(`voice ok: ${words.length} words (${v.meta.level}-level timestamps), cached=${v.cached}, $${v.usd.toFixed(4)}`);
const img = await fal.image({ prompt: "a tiny clay diorama village at dawn, tilt-shift, soft light", aspect: "9:16", cheap: true });
console.log(`image ok: ${img.files.image}, cached=${img.cached}, $${img.usd.toFixed(4)}`);
console.log(`ledger total for ${videoDir}: $${ledgerTotal(videoDir).toFixed(4)}`);
