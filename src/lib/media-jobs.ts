import type { ImageReference } from "./reference-assets.ts";
import { listOutputs, type ComfyAsset } from "./comfy-assets.ts";
import { visualPrompt, type Project } from "./creative.ts";
import { changeEpisode, type Clip } from "./timeline.ts";

export interface MediaDraft {
  episodeId?: string;
  images?: ImageReference[];
  firstFrame?: number;
  lastFrame?: number;
  replaceClipId?: string;
  kind: "music" | "video";
  prompt: string;
  lyrics: string;
  seconds: number;
  seed: number;
}

export interface Shot extends MediaDraft {
  kind: "video";
  episodeId: string;
  replaceClipId: string;
  firstFrame: number;
  label: string;
}
export interface MediaJob extends MediaDraft {
  shots?: Shot[];
  nodes?: string[];
  received?: number[];
  placed?: number[];
  id: string;
  baseUrl: string;
  state: "waiting" | "paused" | "error" | "done";
  error?: string;
  outputs?: string[];
}

export function draftFor(
  p: Project,
  kind: MediaDraft["kind"],
  seed: number,
): MediaDraft {
  const [idea, style, script, final] = p.drafts;
  const music = kind === "music";
  return {
    kind,
    seed,
    seconds: music ? 30 : 5,
    prompt:
      music && p.kind === "music"
        ? [style, final].filter(Boolean).join("\n") || idea
        : music
          ? idea
          : visualPrompt(p, final || script || style || idea),
    lyrics: music && p.kind === "music" ? script : "",
  };
}

// -1 表示素材已删除，要求用户重新选择，避免静默退回文生视频。
export function remapFrames<T extends MediaDraft>(
  draft: T,
  before: File[],
  after: File[],
): T {
  if (
    draft.firstFrame === undefined &&
    draft.lastFrame === undefined &&
    !draft.images
  )
    return draft;
  const locate = (n?: number) =>
    n === undefined ? undefined : after.indexOf(before[n]);
  return {
    ...draft,
    ...(draft.images
      ? {
          images: draft.images.map((r) => ({
            ...r,
            asset: locate(r.asset) ?? -1,
          })),
        }
      : {}),
    firstFrame: locate(draft.firstFrame),
    lastFrame: locate(draft.lastFrame),
  };
}

export function remapJob(
  job: MediaJob,
  before: File[],
  after: File[],
): MediaJob {
  const next = remapFrames(job, before, after);
  return job.shots
    ? { ...next, shots: job.shots.map((s) => remapFrames(s, before, after)) }
    : next;
}

export function validDraft(d: MediaDraft) {
  const [min, max] = d.kind === "music" ? [1, 360] : [4, 15];
  return (
    !!d.prompt.trim() &&
    (!d.images ||
      (d.kind === "video" &&
        d.lastFrame === undefined &&
        d.images.length >= 1 &&
        d.images.length <= 9 &&
        d.images.every((r) => Number.isInteger(r.asset) && r.asset >= 0))) &&
    (d.firstFrame === undefined
      ? d.lastFrame === undefined && !d.replaceClipId
      : d.kind === "video" &&
        Number.isInteger(d.firstFrame) &&
        d.firstFrame >= 0 &&
        (d.lastFrame === undefined ||
          (Number.isInteger(d.lastFrame) && d.lastFrame >= 0))) &&
    Number.isInteger(d.seconds) &&
    d.seconds >= min &&
    d.seconds <= max &&
    Number.isInteger(d.seed) &&
    d.seed >= 0 &&
    d.seed <= 0xffffffff
  );
}

function record(data: unknown): Record<string, unknown> {
  return data && typeof data === "object"
    ? (data as Record<string, unknown>)
    : {};
}

export type MediaResult =
  | { status: "waiting" }
  | { status: "failed"; detail: string }
  | { status: "empty" }
  | {
      status: "ready";
      outputs: ComfyAsset[];
      received?: number[];
      detail?: string;
    };

export function readMediaResult(
  history: Record<string, unknown>,
  job: MediaJob,
): MediaResult {
  if (!Object.hasOwnProperty.call(history, job.id))
    return { status: "waiting" };
  const entry = record(history[job.id]);
  const status = record(entry.status);
  let detail = "";
  if (status.status_str === "error") {
    const message =
      Array.isArray(status.messages) &&
      status.messages.find(
        (row) => Array.isArray(row) && row[0] === "execution_error",
      );
    const reason = record(message?.[1]).exception_message;
    detail = typeof reason === "string" ? reason.slice(0, 400) : "";
    if (!job.shots) return { status: "failed", detail };
  } else if (
    status.completed === false ||
    (job.shots && !status.completed && status.status_str !== "success")
  )
    return { status: "waiting" };
  const ext =
    job.kind === "music"
      ? /\.(mp3|wav|flac|m4a|opus|ogg)$/i
      : /\.(mp4|webm|mov|mkv)$/i;
  if (job.shots) {
    if (
      !job.nodes ||
      job.nodes.length !== job.shots.length ||
      new Set(job.nodes).size !== job.nodes.length
    )
      return { status: "failed", detail };
    const received: number[] = [],
      outputs: ComfyAsset[] = [];
    const nodes = record(entry.outputs);
    job.nodes.forEach((id, index) => {
      const output = listOutputs({
        job: { outputs: { shot: nodes[id] } },
      }).find((item) => ext.test(item.filename));
      if (output) {
        received.push(index);
        outputs.push(output);
      }
    });
    if (!outputs.length)
      return detail ? { status: "failed", detail } : { status: "empty" };
    return { status: "ready", outputs, received, detail };
  }
  const outputs = listOutputs({ job: entry }).filter((item) =>
    ext.test(item.filename),
  );
  return outputs.length ? { status: "ready", outputs } : { status: "empty" };
}

// 后台结果只合并到当前仍在跟踪的同一任务，保留等待期间的全部用户编辑。
export function mergeJob(
  p: Project,
  update: MediaJob,
  files: File[] = [],
  clips: Clip[] = [],
): Project {
  const jobs = p.jobs ?? [];
  const current = jobs.find((j) => j.id === update.id);
  if (!current || current.state === "done" || current.state === "error")
    return p;
  if (update.state === "done" && (current.state !== "waiting" || !files.length))
    return p;
  let timeline = p.timeline;
  const placed: number[] = [];
  const received = update.received ?? [];
  const completed = update.state === "done";
  if (completed && timeline && clips.length === files.length) {
    if (current.replaceClipId || current.shots) {
      for (const [i, output] of clips.entries()) {
        const index = current.shots ? received[i] : 0;
        const target = current.shots ? current.shots[index] : current;
        const duration = output.sourceDuration;
        const episode = timeline.episodes.find(
          (e) => e.id === target?.episodeId,
        );
        if (!episode || !target || !duration || output.track !== "picture")
          continue;
        const match = episode.clips.find(
          (c) =>
            c.id === target.replaceClipId &&
            c.asset === target.firstFrame &&
            c.sourceDuration === null,
        );
        if (!match) continue;
        const length = Math.min(match.duration, duration);
        timeline = changeEpisode(timeline, episode.id, {
          clips: episode.clips.map((c) =>
            c === match
              ? {
                  ...c,
                  asset: p.files.length + i,
                  sourceDuration: duration,
                  duration: length,
                  fadeIn: Math.min(c.fadeIn, length),
                  fadeOut: Math.min(c.fadeOut, length),
                }
              : c,
          ),
        });
        placed.push(index);
      }
    } else {
      const episode = timeline.episodes.find((e) => e.id === current.episodeId);
      if (episode)
        timeline = changeEpisode(timeline, episode.id, {
          clips: [
            ...episode.clips,
            ...clips.map((clip, i) => ({ ...clip, asset: p.files.length + i })),
          ],
        });
    }
  }
  const targets = current.shots ?? [current];
  const reset =
    completed &&
    targets.some(
      (target) =>
        target.replaceClipId &&
        p.generation?.replaceClipId === target.replaceClipId &&
        p.generation.episodeId === target.episodeId,
    );
  return {
    ...p,
    timeline,
    generation:
      reset && p.generation
        ? { ...p.generation, replaceClipId: undefined, episodeId: undefined }
        : p.generation,
    jobs: jobs.map((j) =>
      j.id === update.id
        ? {
            ...update,
            ...(current.shots ? { shots: current.shots, placed } : {}),
            images: current.images,
            firstFrame: current.firstFrame,
            lastFrame: current.lastFrame,
          }
        : j,
    ),
    files: update.state === "done" ? [...p.files, ...files] : p.files,
  };
}
