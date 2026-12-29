import type { Project } from "./creative.ts";
import {
  changeEpisode,
  makeClip,
  schedule,
  type Episode,
  type Clip,
} from "./timeline.ts";

export interface SystemVoice {
  id: string;
  name: string;
  language: string;
}
export interface Casting {
  role: string;
  voice: string;
  rate: number;
}
export interface Line {
  role: string;
  text: string;
  shot?: string;
  episodeId?: string;
  index?: number;
  caption?: string;
}
export interface Take {
  line: Line;
  file: File;
  seconds: number;
}

export function readCast(input: unknown): Casting[] | undefined {
  if (!Array.isArray(input)) return;
  return input
    .filter(
      (v): v is Casting =>
        v &&
        typeof v.role === "string" &&
        v.role.length <= 40 &&
        typeof v.voice === "string" &&
        v.voice.length <= 1024 &&
        typeof v.rate === "number" &&
        v.rate >= 0.5 &&
        v.rate <= 2,
    )
    .map(({ role, voice, rate }) => ({ role, voice, rate }));
}

// 识别行首角色标记。普通段落沿用旁白，长句按标点拆分，避免截断代理对。
export function dialogue(source: string): Line[] {
  const lines: Line[] = [];
  for (const raw of source.split(/\r?\n/)) {
    const s = raw.trim();
    if (!s || /^#{1,6}\s|^!\[.*\]\(.*\)$/.test(s)) continue;
    const match = /^([\p{L}_][\p{L}\p{N}_.· -]{0,19})[：:](?!\/\/)(.+)$/u.exec(
      s,
    );
    const role = match?.[1].trim() ?? "";
    const chars = Array.from((match?.[2] ?? s).trim());
    for (let i = 0; i < chars.length;) {
      let end = Math.min(i + 400, chars.length);
      if (end < chars.length) {
        let j = end;
        while (j > i + 200 && !/[。！？.!?，,\s]/.test(chars[j - 1])) j--;
        if (j > i + 200) end = j;
      }
      const text = chars.slice(i, end).join("").trim();
      if (text) lines.push({ text, role });
      i = end;
    }
  }
  return lines;
}

export function captionLines(episode?: Episode): Line[] {
  return (episode?.clips ?? []).flatMap((c) =>
    c.track === "picture"
      ? dialogue(c.caption).map((line, index) => ({
          index,
          episodeId: episode?.id,
          ...line,
          shot: c.id,
          caption: c.caption,
        }))
      : [],
  );
}

// 对旧项目中缺少台词序号的录音，保守地跳过整个镜头。
export function missingDialogue(p: Project) {
  return (p.timeline?.episodes ?? []).flatMap((ep) => {
    const voices = new Map<string, Set<number | undefined>>();
    for (const c of ep.clips) {
      if (c.track !== "voice" || !c.voiceShot) continue;
      const done = voices.get(c.voiceShot) ?? new Set<number | undefined>();
      done.add(c.voiceLine);
      voices.set(c.voiceShot, done);
    }
    return captionLines(ep).filter((line) => {
      const done = voices.get(line.shot!);
      return !done?.has(undefined) && !done?.has(line.index);
    });
  });
}

export function placeSeriesVoices(p: Project, takes: Take[]) {
  const missing = new Set(
    missingDialogue(p).map((l) =>
      JSON.stringify([l.episodeId, l.shot, l.index, l.caption]),
    ),
  );
  const groups = new Map<string, Take[]>();
  const skipped: File[] = [];
  for (const take of takes) {
    const { episodeId, shot, index, caption } = take.line;
    if (
      !episodeId ||
      !missing.delete(JSON.stringify([episodeId, shot, index, caption]))
    ) {
      skipped.push(take.file);
      continue;
    }
    const group = groups.get(episodeId) ?? [];
    group.push(take);
    groups.set(episodeId, group);
  }
  let files = p.files,
    timeline = p.timeline,
    placed = 0,
    overrun = false;
  for (const [id, group] of groups) {
    const result = placeVoices({ ...p, files, timeline }, id, group, true);
    files = result.files;
    timeline = result.timeline;
    placed += result.placed;
    overrun ||= result.overrun;
  }
  return { files: files.concat(skipped), timeline, placed, overrun };
}

export function placeVoices(
  p: Project,
  episodeId: string | undefined,
  takes: Take[],
  fillMissing = false,
) {
  const timeline = p.timeline;
  const episode = timeline?.episodes.find((e) => e.id === episodeId);
  const files = [...p.files, ...takes.map((t) => t.file)];
  const result = { files, timeline, placed: 0, overrun: false };
  if (!timeline || !episode) return result;
  // 使用完成时的镜头时间，字幕被改动时只保留音频文件。
  const seq = schedule(episode.clips, p.kind !== "music");
  const shots = new Map(
    seq.cues.filter((c) => c.track === "picture").map((c) => [c.id, c]),
  );
  const offsets = new Map<string, number>();
  for (const cue of seq.cues)
    if (cue.track === "voice" && cue.voiceShot)
      offsets.set(cue.voiceShot, cue.end);
  const clips: Clip[] = [];
  for (const [i, { line, file, seconds }] of takes.entries()) {
    const clip = makeClip(p.files.length + i, file, seconds);
    clip.track = "voice";
    if (line.shot) {
      const cue = shots.get(line.shot);
      if (!cue || cue.caption !== line.caption) continue;
      clip.voiceShot = line.shot;
      clip.voiceLine = line.index;
      clip.start = offsets.get(line.shot) ?? cue.at;
      const end = clip.start + seconds;
      offsets.set(line.shot, end);
      if (end > cue.end + 0.001) result.overrun = true;
    }
    clips.push(clip);
  }
  result.placed = clips.length;
  const all = [...episode.clips];
  for (const clip of clips) {
    const before =
      fillMissing && clip.voiceShot && clip.voiceLine !== undefined
        ? all.findIndex(
            (c) =>
              c.voiceShot === clip.voiceShot &&
              c.voiceLine !== undefined &&
              c.voiceLine > clip.voiceLine!,
          )
        : -1;
    if (before < 0) all.push(clip);
    else all.splice(before, 0, clip);
  }
  const added = new Set(clips.map((c) => c.id));
  if (
    p.kind !== "music" &&
    schedule(all, true).cues.some(
      (c) => added.has(c.id) && c.end > seq.duration + 0.001,
    )
  )
    result.overrun = true;
  result.timeline = changeEpisode(timeline, episode.id, { clips: all });
  return result;
}
