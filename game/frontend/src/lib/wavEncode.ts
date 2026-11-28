function clamp(s: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, s));
}

/** Encode mono float samples as a 16-bit PCM WAV (44-byte RIFF header + Int16 LE data). */
export function encodeWav(samples: Float32Array, sampleRate: number): Uint8Array {
  const dataBytes = samples.length * 2;
  const out = new Uint8Array(44 + dataBytes);
  const view = new DataView(out.buffer);

  // RIFF chunk
  out[0] = 0x52; // R
  out[1] = 0x49; // I
  out[2] = 0x46; // F
  out[3] = 0x46; // F
  view.setUint32(4, 36 + dataBytes, true);
  out[8] = 0x57; // W
  out[9] = 0x41; // A
  out[10] = 0x56; // V
  out[11] = 0x45; // E

  // fmt chunk (PCM, mono, 16-bit)
  out[12] = 0x66; // f
  out[13] = 0x6d; // m
  out[14] = 0x74; // t
  out[15] = 0x20; //
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // 1 channel
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample

  // data chunk
  out[36] = 0x64; // d
  out[37] = 0x61; // a
  out[38] = 0x74; // t
  out[39] = 0x61; // a
  view.setUint32(40, dataBytes, true);

  for (let i = 0; i < samples.length; i++) {
    const v = Math.round(clamp(samples[i]!, -1, 1) * 32767);
    view.setInt16(44 + i * 2, v, true);
  }

  return out;
}
