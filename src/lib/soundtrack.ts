import type { Project } from "./creative.ts";
import {
  makeClip,
  schedule,
  envelope,
  type Cue,
  type Sequence,
  type Timeline,
} from "./timeline.ts";

const attack = 0.12;
const release = 0.32;
type Window = { start: number; end: number };

// 合并间隔很短的对白，避免底乐在两句之间突升。
export function speechWindows(sequence: Sequence) {
  const windows: Window[] = [];
  const voice = sequence.cues
    .filter((c) => c.track === "voice" && c.volume > 0)
    .sort((a, b) => a.at - b.at);
  for (const cue of voice) {
    const last = windows[windows.length - 1];
    if (last && cue.at - last.end <= attack + release)
      last.end = Math.max(last.end, cue.end);
    else windows.push({ start: cue.at, end: cue.end });
  }
  return windows;
}

function voiceWeight(windows: Window[], time: number) {
  let left = 0,
    right = windows.length;
  while (left < right) {
    const mid = Math.floor((left + right) / 2);
    if (windows[mid].end + release <= time) left = mid + 1;
    else right = mid;
  }
  const w = windows[left];
  if (!w || time <= w.start - attack) return 0;
  if (time < w.start) return 1 - (w.start - time) / attack;
  return time > w.end ? 1 - (time - w.end) / release : 1;
}

export function mixGain(cue: Cue, windows: Window[], time: number) {
  const reduction = cue.track === "voice" ? 0 : (cue.duck ?? 0);
  return (
    cue.volume *
    envelope(cue, time) *
    (1 - (reduction ? reduction * voiceWeight(windows, time) : 0))
  );
}

// 仅在增益变化处安排事件。淡变曲线与对白压低重叠时分段逼近乘积。
export function gainPoints(cue: Cue, windows: Window[]) {
  const times = new Set([cue.at, cue.end]);
  const peak = Math.min(1, cue.duration / (cue.fadeIn + cue.fadeOut));
  if (cue.fadeIn) times.add(cue.at + cue.fadeIn * peak);
  if (cue.fadeOut) times.add(cue.end - cue.fadeOut * peak);
  if (cue.duck && cue.track !== "voice") {
    for (const w of windows) {
      if (w.start - attack >= cue.end) break;
      if (w.end + release <= cue.at) continue;
      for (const [begin, end] of [
        [w.start - attack, w.start],
        [w.end, w.end + release],
      ]) {
        for (let i = 0; i <= 16; i++) {
          const time = begin + ((end - begin) * i) / 16;
          if (time > cue.at && time < cue.end) times.add(time);
        }
      }
    }
  }
  return [...times]
    .sort((a, b) => a - b)
    .map((time) => ({
      time,
      // 未设置淡出时在源结束的瞬间截断，不能把上一段恒定电平变成淡出。
      gain:
        time === cue.end && cue.fadeOut === 0
          ? mixGain(cue, windows, Math.max(cue.at, time - 1e-9))
          : mixGain(cue, windows, time),
    }));
}

export interface ScoreSettings {
  volume: number;
  duck: number;
  fade: number;
}

export function scoreEpisodes(timeline: Timeline, all: boolean) {
  return timeline.episodes.filter(
    (e) =>
      (all || timeline.active === e.id) &&
      e.clips.some((c) => c.track === "picture"),
  );
}

export function arrangeScore(
  p: Project,
  file: File,
  duration: number,
  ids: string[],
  settings: ScoreSettings,
) {
  const { volume, duck, fade } = settings;
  if (
    !p.timeline ||
    !ids.length ||
    !file.type.startsWith("audio/") ||
    !Number.isFinite(duration) ||
    duration <= 0 ||
    !(
      volume >= 0 &&
      volume <= 2 &&
      duck >= 0 &&
      duck <= 1 &&
      fade >= 0 &&
      fade <= 30
    )
  )
    throw Error("score");
  const files = p.files.includes(file) ? p.files : p.files.slice();
  const asset = files.includes(file)
    ? files.indexOf(file)
    : files.push(file) - 1;
  let count = 0;
  const episodes = p.timeline.episodes.map((ep) => {
    if (!ids.includes(ep.id)) return ep;
    const total = schedule(ep.clips, true).duration;
    if (!total || !Number.isFinite(total)) throw Error("duration");
    const n = Math.max(1, Math.ceil((total - 1e-9) / duration));
    if (n + count > 2000) throw Error("loops");
    const clips = ep.clips.filter((c) => !c.score);
    for (let i = 0; i < n; i++) {
      const start = i * duration;
      const length = Math.min(duration, total - start);
      if (length <= 0) break;
      clips.push({
        ...makeClip(asset, file, duration),
        score: true,
        start,
        duration: length,
        volume,
        duck,
        fadeIn: i === 0 ? Math.min(fade, length / 2) : 0,
        fadeOut: i === n - 1 ? Math.min(fade, length / 2) : 0,
      });
      count++;
    }
    return { ...ep, clips };
  });
  if (!count) throw Error("empty");
  return { files, timeline: { ...p.timeline, episodes } };
}
