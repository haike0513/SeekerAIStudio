import { speechWindows, gainPoints } from "./soundtrack.ts";
import { hasEmbeddedAudio } from "./timeline-player.ts";
import { makeClip, type Cue, subtitles, type Sequence } from "./timeline.ts";

const rate = 48000;

// 双声道 16 位 PCM，按小端顺序交错写入，超出满量程的峰值限幅。
export function pcmWave(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
) {
  const size = left.length * 4;
  if (left.length !== right.length || !size || size > 0xffffffff - 36)
    throw Error("WAV size");
  const buffer = new ArrayBuffer(44 + size);
  const view = new DataView(buffer);
  function tag(offset: number, text: string) {
    for (let i = 0; i < text.length; i++)
      view.setUint8(offset + i, text.charCodeAt(i));
  }
  tag(0, "RIFF");
  view.setUint32(4, 36 + size, true);
  tag(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  tag(36, "data");
  view.setUint32(40, size, true);
  const sample = (n: number) =>
    Math.round(Math.max(-1, Math.min(1, n)) * (n < 0 ? 32768 : 32767));
  for (let i = 0; i < left.length; i++) {
    view.setInt16(44 + i * 4, sample(left[i]), true);
    view.setInt16(46 + i * 4, sample(right[i]), true);
  }
  return new Blob([buffer], { type: "audio/wav" });
}

export async function mixWave(
  files: File[],
  sequence: Sequence,
  signal: AbortSignal,
  progress: (value: number) => void,
  windows = speechWindows(sequence),
  buffers = new Map<File, AudioBuffer>(),
) {
  if (!sequence.duration || sequence.cues.some((c) => c.track === "picture"))
    throw Error("audio only");
  const frames = Math.round(sequence.duration * rate);
  if (frames < 1 || frames * 4 > 0xffffffff - 36) throw Error("WAV size");
  const ctx = new OfflineAudioContext(2, frames, rate);
  for (const [index, cue] of sequence.cues.entries()) {
    signal.throwIfAborted();
    const file = files[cue.asset];
    let buffer = buffers.get(file);
    if (!buffer) {
      buffer = await ctx.decodeAudioData(await file.arrayBuffer());
      buffers.set(file, buffer);
    }
    signal.throwIfAborted();
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    src.connect(gain).connect(ctx.destination);
    const [first, ...points] = gainPoints(cue, windows);
    gain.gain.setValueAtTime(first.gain, first.time);
    for (const point of points)
      gain.gain.linearRampToValueAtTime(point.gain, point.time);
    src.start(cue.at, cue.trim, cue.duration);
    progress((index + 1) / (sequence.cues.length + 1));
  }
  const mixed = await ctx.startRendering();
  signal.throwIfAborted();
  progress(1);
  return pcmWave(
    mixed.getChannelData(0),
    mixed.getChannelData(1),
    mixed.sampleRate,
  );
}

// 分轨从同一时间零点开始，和画面等长。配乐和音效沿用完整人声轨的闪避曲线。
export function stemSequences(
  sequence: Sequence,
  embedded: ReadonlySet<number> = new Set(),
) {
  const audio = sequence.cues.flatMap((cue): Cue[] => {
    if (cue.at >= sequence.duration) return [];
    if (cue.track !== "picture") return [cue];
    if (!embedded.has(cue.asset) || cue.volume === 0) return [];
    return [{ ...cue, track: "sound", original: true }];
  });
  const parts = [
    { name: "dialogue", cues: audio.filter((c) => c.track === "voice") },
    {
      name: "score",
      cues: audio.filter((c) => c.track === "sound" && c.score),
    },
    {
      name: "original",
      cues: audio.filter((c) => c.track === "sound" && c.original),
    },
    {
      name: "sound",
      cues: audio.filter((c) => c.track === "sound" && !c.score && !c.original),
    },
  ].filter((x) => x.cues.length);
  if (parts.length > 1) parts.push({ name: "mix", cues: audio });
  return parts;
}

async function decodeOriginal(file: File, signal: AbortSignal) {
  signal.throwIfAborted();
  try {
    const data = await file.arrayBuffer();
    signal.throwIfAborted();
    const decoded = await new OfflineAudioContext(2, 1, rate).decodeAudioData(
      data,
    );
    signal.throwIfAborted();
    return decoded;
  } catch (error) {
    signal.throwIfAborted();
    if ((await hasEmbeddedAudio(file, signal)) === false) return;
    throw error;
  }
}

export async function extractOriginal(
  file: File,
  cue: Cue,
  signal: AbortSignal,
) {
  const buffer = await decodeOriginal(file, signal);
  if (!buffer) return;
  const start = Math.round(cue.trim * rate);
  const end = Math.min(buffer.length, start + Math.round(cue.duration * rate));
  if (end <= start) return;
  const left = buffer.getChannelData(0).subarray(start, end);
  const right =
    buffer.numberOfChannels > 1
      ? buffer.getChannelData(1).subarray(start, end)
      : left;
  const wav = pcmWave(left, right, rate);
  return {
    file: new File(
      [wav],
      file.name.replace(/\.[^.]*$/, "") +
        "-" +
        crypto.randomUUID().slice(0, 8) +
        ".wav",
      { type: "audio/wav" },
    ),
    duration: left.length / rate,
  };
}

export function originalClip(
  cue: Cue,
  asset: number,
  file: File,
  duration: number,
) {
  return {
    ...makeClip(asset, file, duration),
    original: true,
    originalShot: cue.id,
    start: cue.at,
    volume: cue.volume,
    duck: cue.duck,
    fadeIn: Math.min(duration, cue.fadeIn),
    fadeOut: Math.min(duration, cue.fadeOut),
  };
}

export async function renderStems(
  files: File[],
  sequence: Sequence,
  signal: AbortSignal,
  progress: (n: number) => void,
) {
  const buffers = new Map<File, AudioBuffer>();
  const embedded = new Set<number>();
  const skipped: string[] = [];
  const output = new Map<string, Blob | string>();
  const assets = new Set(
    sequence.cues
      .filter(
        (c) =>
          c.track === "picture" &&
          c.volume > 0 &&
          c.at < sequence.duration &&
          files[c.asset]?.type.startsWith("video/"),
      )
      .map((c) => c.asset),
  );
  for (const index of assets) {
    const file = files[index];
    try {
      const decoded = await decodeOriginal(file, signal);
      if (decoded) {
        buffers.set(file, decoded);
        embedded.add(index);
      }
    } catch {
      signal.throwIfAborted();
      skipped.push(file.name);
    }
  }
  const parts = stemSequences(sequence, embedded);
  if (!parts.length) return { output, skipped };
  const windows = speechWindows(sequence);
  for (const [i, part] of parts.entries()) {
    signal.throwIfAborted();
    const wav = await mixWave(
      files,
      { duration: sequence.duration, cues: part.cues },
      signal,
      (n) => progress((i + n) / parts.length),
      windows,
      buffers,
    );
    output.set(part.name + ".wav", wav);
  }
  const srt = subtitles(sequence);
  if (srt) output.set("captions.srt", srt);
  signal.throwIfAborted();
  return { output, skipped };
}
