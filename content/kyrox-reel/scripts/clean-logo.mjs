/**
 * Rebuilds a clean, anti-aliased version of the KYROX logo PNG.
 *
 * The saved source is a bitmap trace with compression noise: jagged alpha edges,
 * white fringe pixels and pinholes. This script keeps the exact silhouette but
 * rebuilds the alpha channel and edge colours so the mark renders cleanly at
 * video scale, then downsamples to a 720px working asset.
 *
 * Usage: node scripts/clean-logo.mjs <source.png> <out.png>
 */
import {execFileSync} from 'node:child_process';
import {readFileSync, writeFileSync, mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';

const [source, out] = process.argv.slice(2);
if (!source || !out) throw new Error('usage: clean-logo.mjs <source.png> <out.png>');

const tmp = mkdtempSync(path.join(tmpdir(), 'kyrox-logo-'));
const RAW = path.join(tmp, 'logo.rgba');

// Probe dimensions, then decode to raw RGBA.
const probe = execFileSync('ffprobe', [
  '-v', 'error',
  '-select_streams', 'v:0',
  '-show_entries', 'stream=width,height',
  '-of', 'csv=p=0',
  source,
]).toString().trim().split(',');
const W = Number(probe[0]);
const H = Number(probe[1]);
if (!Number.isFinite(W) || !Number.isFinite(H)) throw new Error('could not read image size');

execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', source, '-f', 'rawvideo', '-pix_fmt', 'rgba', RAW]);
const src = readFileSync(RAW);
if (src.length !== W * H * 4) throw new Error(`unexpected buffer ${src.length}`);

const alpha = new Uint8Array(W * H);
for (let i = 0, p = 0; i < src.length; i += 4, p += 1) alpha[p] = src[i + 3];

// 1. Keep only large connected components, removing trace speckles.
const visited = new Uint8Array(W * H);
const keep = new Uint8Array(W * H);
const stack = new Int32Array(W * H);
const MIN_COMPONENT = 1200;

for (let start = 0; start < W * H; start += 1) {
  if (visited[start] || alpha[start] <= 127) continue;
  let top = 0;
  stack[top++] = start;
  visited[start] = 1;
  const members = [];
  while (top > 0) {
    const index = stack[--top];
    members.push(index);
    const x = index % W;
    const y = (index - x) / W;
    if (x > 0 && !visited[index - 1] && alpha[index - 1] > 127) {
      visited[index - 1] = 1;
      stack[top++] = index - 1;
    }
    if (x < W - 1 && !visited[index + 1] && alpha[index + 1] > 127) {
      visited[index + 1] = 1;
      stack[top++] = index + 1;
    }
    if (y > 0 && !visited[index - W] && alpha[index - W] > 127) {
      visited[index - W] = 1;
      stack[top++] = index - W;
    }
    if (y < H - 1 && !visited[index + W] && alpha[index + W] > 127) {
      visited[index + W] = 1;
      stack[top++] = index + W;
    }
  }
  if (members.length >= MIN_COMPONENT) for (const index of members) keep[index] = 255;
}

// 2. Fill pinholes: enclosed transparent regions smaller than the threshold.
const seen = new Uint8Array(W * H);
const MAX_HOLE = 220;
for (let start = 0; start < W * H; start += 1) {
  if (seen[start] || keep[start] > 0) continue;
  let top = 0;
  stack[top++] = start;
  seen[start] = 1;
  const members = [];
  let touchesEdge = false;
  while (top > 0) {
    const index = stack[--top];
    members.push(index);
    const x = index % W;
    const y = (index - x) / W;
    if (x === 0 || y === 0 || x === W - 1 || y === H - 1) touchesEdge = true;
    if (x > 0 && !seen[index - 1] && keep[index - 1] === 0) {
      seen[index - 1] = 1;
      stack[top++] = index - 1;
    }
    if (x < W - 1 && !seen[index + 1] && keep[index + 1] === 0) {
      seen[index + 1] = 1;
      stack[top++] = index + 1;
    }
    if (y > 0 && !seen[index - W] && keep[index - W] === 0) {
      seen[index - W] = 1;
      stack[top++] = index - W;
    }
    if (y < H - 1 && !seen[index + W] && keep[index + W] === 0) {
      seen[index + W] = 1;
      stack[top++] = index + W;
    }
  }
  if (!touchesEdge && members.length <= MAX_HOLE) for (const index of members) keep[index] = 255;
}

// 3. Premultiplied 3x3 blur for clean edges without white fringe.
const channels = [new Float32Array(W * H), new Float32Array(W * H), new Float32Array(W * H)];
const work = [new Float32Array(W * H), new Float32Array(W * H), new Float32Array(W * H)];
const aF = new Float32Array(W * H);
const aWork = new Float32Array(W * H);

for (let p = 0, i = 0; p < W * H; p += 1, i += 4) {
  const a = keep[p];
  aF[p] = a;
  channels[0][p] = src[i] * a;
  channels[1][p] = src[i + 1] * a;
  channels[2][p] = src[i + 2] * a;
}

const blur = (input, output) => {
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      let sum = 0;
      let count = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        const ny = y + dy;
        if (ny < 0 || ny >= H) continue;
        for (let dx = -1; dx <= 1; dx += 1) {
          const nx = x + dx;
          if (nx < 0 || nx >= W) continue;
          sum += input[ny * W + nx];
          count += 1;
        }
      }
      output[y * W + x] = sum / count;
    }
  }
};

for (const channel of channels) {
  blur(channel, work[0]);
  blur(work[0], channel);
}
blur(aF, aWork);
blur(aWork, aF);

const outBuf = Buffer.alloc(W * H * 4);
for (let p = 0, i = 0; p < W * H; p += 1, i += 4) {
  const a = Math.max(0, Math.min(255, aF[p]));
  outBuf[i + 3] = Math.round(a);
  for (let c = 0; c < 3; c += 1) {
    const value = a > 0.5 ? channels[c][p] / a : 0;
    outBuf[i] = outBuf[i];
    outBuf[i + 1] = outBuf[i + 1];
    outBuf[i + 2] = outBuf[i + 2];
    outBuf[i + c] = Math.max(0, Math.min(255, Math.round(value)));
  }
}

const CLEAN = path.join(tmp, 'clean.png');
execFileSync('ffmpeg', [
  '-y', '-loglevel', 'error',
  '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`,
  '-i', '-',
  '-vf', 'scale=720:-1:flags=lanczos',
  out,
], {input: outBuf});

console.log(JSON.stringify({source, out, width: 720}));
