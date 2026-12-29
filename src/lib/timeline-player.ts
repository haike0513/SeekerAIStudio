import { mixGain, speechWindows } from "./soundtrack.ts";
import {
  envelope,
  makeClip,
  schedule,
  type Cue,
  type Sequence,
} from "./timeline.ts";

const lengths = new WeakMap<File, number>();

function waitForElement(
  el: HTMLMediaElement,
  event: "loadedmetadata" | "loadeddata" | "seeked",
  signal: AbortSignal,
) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const clear = () => {
      clearTimeout(timer);
      el.removeEventListener(event, ok);
      el.removeEventListener("error", fail);
      signal.removeEventListener("abort", fail);
    };
    const ok = () => {
      clear();
      resolve();
    };
    const fail = () => {
      clear();
      reject(Error("decode"));
    };
    const timer = setTimeout(fail, 30000);
    el.addEventListener(event, ok);
    el.addEventListener("error", fail);
    signal.addEventListener("abort", fail);
  });
}

function release(el: HTMLMediaElement) {
  el.pause();
  el.removeAttribute("src");
  el.load();
}

// 解码失败时再检查媒体轨道，区分无声画面与无法提取的内嵌音频。
export async function hasEmbeddedAudio(file: File, signal: AbortSignal) {
  const el = document.createElement("video") as HTMLVideoElement & {
    captureStream?: () => MediaStream;
    audioTracks?: { length: number };
  };
  const url = URL.createObjectURL(file);
  try {
    const ready = waitForElement(el, "loadeddata", signal);
    el.src = url;
    await ready;
    if (el.audioTracks) return el.audioTracks.length > 0;
    const stream = el.captureStream?.();
    if (!stream) return undefined;
    try {
      return stream.getAudioTracks().length > 0;
    } finally {
      for (const track of stream.getTracks()) track.stop();
    }
  } finally {
    release(el);
    URL.revokeObjectURL(url);
  }
}

// 浏览器按扩展名将音频 WebM 标为视频。仅读取元数据，不改动原始字节。
export async function classifyWebM(file: File, signal: AbortSignal) {
  if (!/\.webm$/i.test(file.name) || file.type === "audio/webm") return file;
  const el = document.createElement("video");
  const url = URL.createObjectURL(file);
  try {
    el.preload = "metadata";
    const ready = waitForElement(el, "loadedmetadata", signal);
    el.src = url;
    await ready;
    const type = el.videoWidth ? "video/webm" : "audio/webm";
    return file.type === type
      ? file
      : new File([file], file.name, { type, lastModified: file.lastModified });
  } catch {
    return file;
  } finally {
    release(el);
    URL.revokeObjectURL(url);
  }
}

async function duration(file: File, signal: AbortSignal) {
  if (file.type.startsWith("image/")) return null;
  const cached = lengths.get(file);
  if (cached) return cached;
  const el = document.createElement(
    file.type.startsWith("audio/") ? "audio" : "video",
  );
  const url = URL.createObjectURL(file);
  try {
    el.preload = "metadata";
    const ready = waitForElement(el, "loadedmetadata", signal);
    el.src = url;
    await ready;
    // MediaRecorder 的 WebM 可能不带总时长，定位末尾让浏览器解析最后的时间戳。
    if (el.duration === Infinity) {
      const seek = waitForElement(el, "seeked", signal);
      el.currentTime = 1e10;
      await seek;
    }
    const value = Math.floor(el.duration * 1000) / 1000;
    if (!Number.isFinite(value) || value <= 0) throw Error("duration");
    lengths.set(file, value);
    return value;
  } finally {
    release(el);
    URL.revokeObjectURL(url);
  }
}

export async function clipFromFile(
  file: File,
  index: number,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  return makeClip(index, file, await duration(file, signal));
}

export async function sequenceForFiles(
  files: File[],
  video: boolean,
  signal: AbortSignal,
) {
  const clips = [];
  for (const [i, file] of files.entries()) {
    if (!video && !file.type.startsWith("audio/")) continue;
    clips.push(await clipFromFile(file, i, signal));
  }
  return schedule(clips, video);
}

interface Source {
  el: HTMLImageElement | HTMLMediaElement;
  gain?: GainNode;
  started: boolean;
}

function draw(
  canvas: HTMLCanvasElement,
  el: HTMLImageElement | HTMLVideoElement,
  cue: Cue,
  t: number,
) {
  const ctx = canvas.getContext("2d")!;
  const { width, height } = canvas;
  const w = el instanceof HTMLVideoElement ? el.videoWidth : el.naturalWidth;
  const h = el instanceof HTMLVideoElement ? el.videoHeight : el.naturalHeight;
  const scale = Math.min(width / w, height / h);
  ctx.fillStyle = "black";
  ctx.fillRect(0, 0, width, height);
  ctx.globalAlpha = envelope(cue, t);
  ctx.drawImage(
    el,
    (width - w * scale) / 2,
    (height - h * scale) / 2,
    w * scale,
    h * scale,
  );
  ctx.globalAlpha = 1;
  if (cue.caption.trim()) {
    ctx.font = "600 36px system-ui";
    ctx.textAlign = "center";
    ctx.lineJoin = "round";
    ctx.lineWidth = 7;
    ctx.strokeStyle = "#111";
    ctx.fillStyle = "#fff";
    const lines = cue.caption.trim().split(/\r?\n/);
    lines.forEach((line, i) => {
      const y = height - 52 - (lines.length - i - 1) * 46;
      ctx.strokeText(line, width / 2, y, width - 112);
      ctx.fillText(line, width / 2, y, width - 112);
    });
  }
}

interface Playback {
  files: File[];
  sequence: Sequence;
  signal: AbortSignal;
  video: boolean;
  preview?: HTMLCanvasElement;
  start?: number;
  progress?: (seconds: number) => void;
}

export async function scrub(
  canvas: HTMLCanvasElement,
  file: File,
  cue: Cue,
  time: number,
  signal: AbortSignal,
) {
  const url = URL.createObjectURL(file);
  const el = file.type.startsWith("image/")
    ? new Image()
    : document.createElement("video");
  try {
    if (el instanceof HTMLVideoElement) {
      const loaded = waitForElement(el, "loadeddata", signal);
      el.src = url;
      await loaded;
      // 部分容器的第一帧时间戳略晚于 0，首帧预览向片内取样。
      const offset =
        cue.trim + Math.max(Math.min(0.04, cue.duration / 2), time - cue.at);
      if (offset > 0) {
        const seek = waitForElement(el, "seeked", signal);
        el.currentTime = offset;
        await seek;
      }
    } else {
      el.src = url;
      await el.decode();
    }
    signal.throwIfAborted();
    canvas.width = 1280;
    canvas.height = 720;
    draw(canvas, el, cue, time);
  } finally {
    if (el instanceof HTMLVideoElement) release(el);
    URL.revokeObjectURL(url);
  }
}

// 预览与导出共用同一时间轴、混音增益、画面和字幕渲染。只预载即将出现的素材。
export async function playSequence(options: Playback) {
  const { files, sequence, signal, video, preview, progress } = options;
  const start = preview ? (options.start ?? 0) : 0;
  signal.throwIfAborted();
  if (!(sequence.duration > start)) throw Error("empty");
  const canvas = preview ?? document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = new AudioContext();
  const mix = ctx.createMediaStreamDestination();
  const stream = preview || !video ? new MediaStream() : canvas.captureStream();
  const sources = new Map<Cue, Source>();
  const urls = new Map<File, string>();
  const controller = new AbortController();
  const local = controller.signal;
  const stop = () => controller.abort();
  signal.addEventListener("abort", stop, { once: true });
  let recorder: MediaRecorder | undefined;
  let timer = 0;
  let rejectPlayback: (reason: unknown) => void = () => {};
  const failed = new Promise<never>((_, reject) => {
    rejectPlayback = reject;
    local.addEventListener("abort", () => reject(local.reason), { once: true });
  });
  const windows = speechWindows(sequence);
  const cues = sequence.cues
    .filter((c) => c.end > start && c.at < sequence.duration)
    .sort((a, b) => a.at - b.at);
  async function prepare(cue: Cue) {
    const file = files[cue.asset];
    const url = urls.get(file) ?? URL.createObjectURL(file);
    urls.set(file, url);
    if (file.type.startsWith("image/")) {
      const el = new Image();
      sources.set(cue, { el, started: false });
      el.src = url;
      await el.decode();
      return;
    }
    const el = document.createElement(
      cue.track === "picture" ? "video" : "audio",
    );
    const gain = ctx.createGain();
    sources.set(cue, { el, gain, started: false });
    gain.gain.value = 0;
    ctx
      .createMediaElementSource(el)
      .connect(gain)
      .connect(preview ? ctx.destination : mix);
    const loaded = waitForElement(el, "loadeddata", local);
    el.preload = "auto";
    el.src = url;
    await loaded;
    local.throwIfAborted();
    const offset = cue.trim + Math.max(0, start - cue.at);
    if (offset > 0) {
      const seek = waitForElement(el, "seeked", local);
      el.currentTime = offset;
      await seek;
    }
    el.onerror = () => rejectPlayback(Error("decode"));
  }
  try {
    await Promise.race([ctx.resume(), failed]);
    const initial = cues.filter((c) => c.at <= start + 1);
    await Promise.race([Promise.all(initial.map(prepare)), failed]);
    let next = initial.length;
    const chunks: Blob[] = [];
    let finished: Promise<void> | undefined;
    if (!preview) {
      if (cues.some((c) => !files[c.asset].type.startsWith("image/")))
        stream.addTrack(mix.stream.getAudioTracks()[0]);
      const recording = new MediaRecorder(stream, {
        mimeType: video ? "video/webm" : "audio/webm",
      });
      recorder = recording;
      finished = new Promise<void>((resolve) => {
        recording.ondataavailable = (e) => {
          if (e.data.size) chunks.push(e.data);
        };
        recording.onerror = () => rejectPlayback(Error("record"));
        recording.onstop = () => resolve();
      });
      recording.start(1000);
    }
    const origin = ctx.currentTime - start;
    const playback = new Promise<void>((resolve, reject) => {
      const tick = () => {
        try {
          const time = ctx.currentTime - origin;
          if (time >= sequence.duration) {
            progress?.(sequence.duration);
            resolve();
            return;
          }
          progress?.(time);
          while (next < cues.length && cues[next].at <= time + 1) {
            void prepare(cues[next++]).catch(reject);
          }
          for (const [cue, source] of sources) {
            if (time < cue.at) continue;
            const el = source.el;
            if (time >= cue.end) {
              if (el instanceof HTMLMediaElement) {
                el.onerror = null;
                release(el);
                source.gain?.disconnect();
              }
              sources.delete(cue);
              continue;
            }
            if (el instanceof HTMLMediaElement) {
              if (el.readyState < 2 || el.seeking) continue;
              const gain = source.gain!;
              gain.gain.setTargetAtTime(
                mixGain(cue, windows, time),
                ctx.currentTime,
                0.005,
              );
              if (!source.started) {
                source.started = true;
                void el.play().catch((err) => {
                  if (sources.has(cue)) reject(err);
                });
              }
            }
            if (
              el instanceof HTMLVideoElement ||
              (el instanceof HTMLImageElement && el.naturalWidth)
            )
              draw(canvas, el, cue, time);
          }
          timer = window.setTimeout(tick, 16);
        } catch (e) {
          reject(e);
        }
      };
      tick();
    });
    await Promise.race([playback, failed]);
    if (recorder && finished) {
      recorder.stop();
      await Promise.race([finished, failed]);
      if (!chunks.length) throw Error("empty");
      return new Blob(chunks, { type: recorder.mimeType });
    }
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", stop);
    controller.abort();
    if (recorder && recorder.state !== "inactive") recorder.stop();
    for (const { el } of sources.values())
      if (el instanceof HTMLMediaElement) {
        el.onerror = null;
        release(el);
      }
    stream.getTracks().forEach((track) => track.stop());
    mix.stream.getTracks().forEach((track) => track.stop());
    urls.forEach((url) => URL.revokeObjectURL(url));
    void ctx.close();
  }
}
