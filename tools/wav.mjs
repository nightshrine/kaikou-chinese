import fs from 'fs';
/** 16bit PCM / 32bit float の wav を読む */
export function readWav(p) {
  const b = fs.readFileSync(p); let o = 12, sr = 0, fmt = 1, bits = 16, ch = 1;
  while (o < b.length) { const id = b.toString('ascii', o, o + 4), n = b.readUInt32LE(o + 4); if (id === 'fmt ') { fmt = b.readUInt16LE(o + 8); ch = b.readUInt16LE(o + 10); sr = b.readUInt32LE(o + 12); bits = b.readUInt16LE(o + 22); }
    if (id === 'data') { const e = Math.min(b.length, o + 8 + n), k = bits / 8, m = Math.floor((e - o - 8) / k / ch), x = new Float32Array(m); for (let i = 0; i < m; i++) { const q = o + 8 + i * k * ch; x[i] = bits === 32 ? b.readFloatLE(q) : b.readInt16LE(q) / 32768; } return { x, sr }; }
    o += 8 + n + (n & 1); }
  throw new Error('data がない: ' + p);
}
