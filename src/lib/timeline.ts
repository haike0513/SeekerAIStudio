import { readBoard, type BoardShot } from "./storyboard.ts";
import type { Project } from "./creative";

export const tracks = ["picture", "sound", "voice"] as const;
export type Track = (typeof tracks)[number];

export interface Clip {
  id: string;
  asset: number;
  track: Track;
  // 时间统一以秒计。空起点表示衔接同轨上一个片段。
  start: number | null;
  trim: number;
  duration: number;
  sourceDuration: number | null;
  volume: number;
  fadeIn: number;
  fadeOut: number;
  caption: string;
  prompt?: string;
  voiceShot?: string;
  voiceLine?: number;
  original?: boolean;
  originalShot?: string;
  score?: boolean;
  duck?: number;
  boardId?: string;
  motion?: { prompt: string; seconds: number; seed: number; link: boolean };
}

export interface Episode {
  id: string;
  title: string;
  script: string;
  board?: BoardShot[];
  clips: Clip[];
}

export interface Timeline {
  active: string;
  episodes: Episode[];
}

export function episode(
  title: string,
  script = "",
  clips: Clip[] = [],
): Episode {
  return { id: crypto.randomUUID(), title, script, clips };
}

export function makeClip(
  asset: number,
  file: File,
  sourceDuration: number | null,
): Clip {
  return {
    id: crypto.randomUUID(),
    asset,
    track: file.type.startsWith("audio/") ? "sound" : "picture",
    start: null,
    trim: 0,
    duration: sourceDuration ?? 3,
    sourceDuration,
    volume: 1,
    fadeIn: 0,
    fadeOut: 0,
    caption: "",
  };
}

export function activeEpisode(timeline: Timeline) {
  return (
    timeline.episodes.find((e) => e.id === timeline.active) ??
    timeline.episodes[0]
  );
}

// 原画面被移除或用户切换音轨时解除关联，保留最后一次预览的绝对时间。
function retainTiming(before: Clip[], after: Clip[]) {
  if (!after.some((c) => c.voiceShot || c.originalShot)) return after;
  const ids = new Set(
    after.filter((c) => c.track === "picture").map((c) => c.id),
  );
  const starts = new Map(schedule(before, true).cues.map((c) => [c.id, c.at]));
  return after.map((c) =>
    (c.voiceShot && (!ids.has(c.voiceShot) || c.track !== "voice")) ||
    (c.originalShot && (!ids.has(c.originalShot) || c.track !== "sound"))
      ? {
          ...c,
          voiceShot: undefined,
          originalShot: undefined,
          start: starts.get(c.id) ?? c.start,
        }
      : c,
  );
}

export function changeEpisode(
  timeline: Timeline,
  episodeId: string,
  patch: Partial<Pick<Episode, "title" | "script" | "clips" | "board">>,
): Timeline {
  return {
    ...timeline,
    episodes: timeline.episodes.map((e) =>
      e.id === episodeId
        ? {
            ...e,
            ...patch,
            clips: patch.clips ? retainTiming(e.clips, patch.clips) : e.clips,
          }
        : e,
    ),
  };
}

export function remapTimeline(
  timeline: Timeline,
  before: File[],
  after: File[],
): Timeline {
  const positions = new Map(after.map((file, i) => [file, i]));
  return {
    ...timeline,
    episodes: timeline.episodes.map((e) => ({
      ...e,
      clips: retainTiming(
        e.clips,
        e.clips.flatMap((clip) => {
          const asset = positions.get(before[clip.asset]);
          return asset === undefined ? [] : [{ ...clip, asset }];
        }),
      ),
    })),
  };
}

export function schedule(clips: Clip[], video: boolean) {
  // 按镜头标识跟随画面重排。同一镜头的多段配音按人声轨顺序接续。
  const anchors = new Map<string, number>();
  let pictureTime = 0;
  for (const c of clips)
    if (c.track === "picture") {
      anchors.set(c.id, pictureTime);
      pictureTime += c.duration;
    }
  const pictureStarts = new Map(anchors);
  const ends = { picture: 0, sound: 0, voice: 0 };
  const cues = clips.map((clip) => {
    const shot = clip.track === "voice" ? clip.voiceShot : undefined;
    const start = shot
      ? anchors.get(shot)
      : clip.track === "sound" && clip.originalShot
        ? pictureStarts.get(clip.originalShot)
        : undefined;
    const at =
      clip.track === "picture"
        ? ends.picture
        : (start ?? clip.start ?? ends[clip.track]);
    const end = at + clip.duration;
    ends[clip.track] = end;
    if (shot && start !== undefined) anchors.set(shot, end);
    return { ...clip, ...(start !== undefined ? { start } : {}), at, end };
  });
  const duration = video
    ? ends.picture
    : cues.reduce((n, c) => Math.max(n, c.end), 0);
  return { duration, cues };
}

export type Sequence = ReturnType<typeof schedule>;
export type Cue = Sequence["cues"][number];

// 同一轨道允许多个音频同时播放，重叠部分分行显示。
export function lanes(cues: Cue[], track: Track) {
  const rows: Cue[][] = [[]];
  const ordered = cues
    .filter((c) => c.track === track)
    .sort((a, b) => a.at - b.at);
  for (const cue of ordered) {
    const free = rows.find(
      (row) => !row.length || row[row.length - 1].end <= cue.at,
    );
    if (free) free.push(cue);
    else rows.push([cue]);
  }
  return rows;
}

export function canSplit(c: Cue, time: number) {
  return time - c.at >= 0.01 && c.end - time >= 0.01;
}

export function splitClip(clips: Clip[], cue: Cue, time: number) {
  const index = clips.findIndex((c) => c.id === cue.id);
  if (index === -1 || !canSplit(cue, time)) return clips;
  const base = clips[index];
  const first = time - cue.at;
  const nextId = crypto.randomUUID();
  // 画面切开后，跨过切点的关联原声也要分别跟随两个镜头。
  return clips.flatMap((clip): Clip[] => {
    const paired = base.track === "picture" && clip.originalShot === base.id;
    if (clip !== base && !paired) return [clip];
    if (clip.duration - first < 0.01 && paired) return [clip];
    return splitParts(
      clip,
      first,
      time,
      paired ? crypto.randomUUID() : nextId,
      paired ? nextId : undefined,
    );
  });
}

function splitParts(
  base: Clip,
  first: number,
  time: number,
  id: string,
  originalShot?: string,
): Clip[] {
  const last = base.duration - first;
  return [
    {
      ...base,
      duration: first,
      fadeOut: 0,
      fadeIn: Math.min(base.fadeIn, first),
    },
    {
      ...base,
      id,
      duration: last,
      trim: base.sourceDuration === null ? 0 : base.trim + first,
      start: base.originalShot ? time : null,
      originalShot,
      fadeIn: 0,
      fadeOut: Math.min(base.fadeOut, last),
    },
  ];
}

export function envelope(cue: Cue, time: number) {
  if (time < cue.at || time >= cue.end) return 0;
  return Math.min(
    1,
    cue.fadeIn ? (time - cue.at) / cue.fadeIn : 1,
    cue.fadeOut ? (cue.end - time) / cue.fadeOut : 1,
  );
}

export function timecode(time: number) {
  const ms = Math.round(time * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    pad(Math.floor(ms / 3600000)) +
    ":" +
    pad(Math.floor(ms / 60000) % 60) +
    ":" +
    pad(Math.floor(ms / 1000) % 60) +
    "," +
    String(ms % 1000).padStart(3, "0")
  );
}

export function subtitles(sequence: Sequence) {
  return sequence.cues
    .filter((c) => c.track === "picture" && c.caption.trim())
    .map((c, i) =>
      [
        i + 1,
        timecode(c.at) + " --> " + timecode(c.end),
        c.caption.trim().replace(/\r?\n\s*\n/g, "\n"),
      ].join("\n"),
    )
    .join("\n\n");
}

// 分集与时间线来自可编辑的项目包，逐项检查类型、文件引用、时间和唯一标识。
function check(ok: unknown): asserts ok {
  if (!ok) throw Error("Invalid timeline");
}
function object(value: unknown) {
  check(value && typeof value === "object" && !Array.isArray(value));
  return value as Record<string, unknown>;
}

function readMotion(input: unknown): Pick<Clip, "motion"> {
  if (!input || typeof input !== "object") return {};
  const { prompt, seconds, seed, link } = input as Record<string, unknown>;
  if (
    typeof prompt !== "string" ||
    typeof seconds !== "number" ||
    typeof seed !== "number" ||
    typeof link !== "boolean"
  )
    return {};
  return { motion: { prompt, seconds, seed, link } };
}
export function readTimeline(
  raw: unknown,
  project: Project,
): Timeline | undefined {
  if (raw === undefined) return;
  const data = object(raw);
  const ids = new Set<string>();
  function id(value: unknown) {
    check(
      typeof value === "string" &&
        value.length > 0 &&
        value.length <= 128 &&
        !ids.has(value),
    );
    ids.add(value);
    return value;
  }
  function seconds(value: unknown) {
    check(typeof value === "number" && Number.isFinite(value) && value >= 0);
    return value;
  }
  check(Array.isArray(data.episodes) && data.episodes.length > 0);
  const episodes = data.episodes.map((value): Episode => {
    const e = object(value);
    check(
      typeof e.title === "string" &&
        typeof e.script === "string" &&
        Array.isArray(e.clips),
    );
    const clips = e.clips.map((input): Clip => {
      const c = object(input);
      const asset = seconds(c.asset);
      check(Number.isInteger(asset) && asset < project.files.length);
      const type = project.files[asset].type;
      const track = c.track;
      check(track === "picture" || track === "sound" || track === "voice");
      check(
        track === "picture"
          ? /^(image|video)\//.test(type) && project.kind !== "music"
          : type.startsWith("audio/"),
      );
      const trim = seconds(c.trim),
        duration = seconds(c.duration);
      const sourceDuration =
        c.sourceDuration === null ? null : seconds(c.sourceDuration);
      check(
        duration > 0 &&
          (type.startsWith("image/")
            ? sourceDuration === null && !trim
            : sourceDuration !== null &&
              trim + duration <= sourceDuration + 0.001),
      );
      const start = c.start === null ? null : seconds(c.start);
      const duck = c.duck === undefined ? undefined : seconds(c.duck);
      check(duck === undefined || duck <= 1);
      const volume = seconds(c.volume),
        fadeIn = seconds(c.fadeIn),
        fadeOut = seconds(c.fadeOut);
      check(
        (track !== "picture" || start === null) &&
          volume <= 2 &&
          fadeIn <= duration &&
          fadeOut <= duration &&
          typeof c.caption === "string",
      );
      return {
        id: id(c.id),
        asset,
        track,
        start,
        trim,
        duration,
        sourceDuration,
        volume,
        fadeIn,
        fadeOut,
        caption: c.caption,
        ...(duck !== undefined ? { duck } : {}),
        ...(track === "sound" && c.score === true ? { score: true } : {}),
        ...(track === "sound" && c.original === true && c.score !== true
          ? {
              original: true,
              ...(typeof c.originalShot === "string"
                ? { originalShot: c.originalShot }
                : {}),
            }
          : {}),
        ...(track === "voice" &&
        typeof c.voiceLine === "number" &&
        Number.isSafeInteger(c.voiceLine) &&
        c.voiceLine >= 0
          ? { voiceLine: c.voiceLine }
          : {}),
        ...readMotion(c.motion),
        ...(track === "picture" && typeof c.boardId === "string"
          ? { boardId: c.boardId }
          : {}),
        ...(track === "voice" && typeof c.voiceShot === "string"
          ? { voiceShot: c.voiceShot }
          : {}),
        ...(typeof c.prompt === "string" ? { prompt: c.prompt } : {}),
      };
    });
    const pictures = new Set(
      clips.filter((c) => c.track === "picture").map((c) => c.id),
    );
    for (const c of clips)
      if (c.originalShot !== undefined) check(pictures.has(c.originalShot));
    const board = readBoard(e.board);
    return {
      id: id(e.id),
      title: e.title,
      script: e.script,
      clips,
      ...(board ? { board } : {}),
    };
  });
  const active = data.active;
  check(typeof active === "string" && episodes.some((e) => e.id === active));
  return { active, episodes };
}
