// Writes a trained model as the module the app loads: `node pack.mjs model.bin keymodel.weights.ts`.
// Format: the 8 int32 sizes, then per tensor a float32 scale and int16 values, all as base64.
import { readFileSync, writeFileSync } from 'node:fs';

const [from, to] = process.argv.slice(2);
const file = readFileSync(from);
const bytes = file.buffer.slice(file.byteOffset, file.byteOffset + file.length);
const sizes = new Int32Array(bytes, 0, 8);
const weights = new Float32Array(bytes, 32);
const [, c1, c2, hidden, summary, last, rivals, context] = sizes;
const [PLACES, REGISTER, ANSWERS] = [22, 4, 2];
const tensors = [
  5 * context * c1, c1, 3 * c1 * c2, c2, (PLACES * c2 + REGISTER) * hidden, hidden,
  hidden * summary, summary, (rivals * summary + hidden) * last, last, last * ANSWERS, ANSWERS,
];
if (tensors.reduce((a, b) => a + b, 0) !== weights.length) throw new Error(`${from} has an unexpected size`);

const parts = [Buffer.from(bytes, 0, 32)];
let at = 0;
for (const n of tensors) {
  const w = weights.subarray(at, at + n);
  at += n;
  const scale = w.reduce((m, v) => Math.max(m, Math.abs(v)), 0) / 32767 || 1;
  const out = Buffer.alloc(4 + 2 * n);
  out.writeFloatLE(scale, 0);
  w.forEach((v, i) => out.writeInt16LE(Math.round(v / scale), 4 + 2 * i));
  parts.push(out);
}
const lines = Buffer.concat(parts).toString('base64').match(/.{1,180}/g);
writeFileSync(to, `/** Weights of the key model (\`keymodel.ts\`), written by \`tools/mic-model\`. Do not edit. */\nexport const KEY_MODEL =\n  '${lines.join("' +\n  '")}';\n`);
console.log(`${weights.length} weights written to ${to}`);
