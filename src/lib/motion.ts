import { visualPrompt, type Project } from "./creative.ts";
import { type Shot, type MediaJob, validDraft } from "./media-jobs.ts";
import { changeEpisode, type Clip } from "./timeline.ts";

export interface ShotRow {
  key: string;
  shot: Shot;
  next?: number;
  motion: NonNullable<Clip["motion"]>;
  pending: boolean;
}

export function shotRows(p: Project, all: boolean): ShotRow[] {
  const timeline = p.timeline;
  if (!timeline) return [];
  const pending = new Set(
    (p.jobs ?? []).flatMap((job) =>
      job.state === "waiting" || job.state === "paused"
        ? (job.shots ?? [job]).map((s) => s.replaceClipId)
        : [],
    ),
  );
  const rows: ShotRow[] = [];
  for (const ep of timeline.episodes) {
    if (!all && ep.id !== timeline.active) continue;
    const pictures = ep.clips.filter((c) => c.track === "picture");
    pictures.forEach((clip, i) => {
      if (!p.files[clip.asset]?.type.startsWith("image/")) return;
      const after = pictures[i + 1]?.asset;
      const next = p.files[after]?.type.startsWith("image/")
        ? after
        : undefined;
      const motion = clip.motion ?? {
        prompt:
          clip.prompt ||
          visualPrompt(p, clip.caption.trim() || ep.script.trim() || p.name),
        seconds: Math.max(4, Math.min(15, Math.ceil(clip.duration))),
        seed: parseInt(clip.id.slice(0, 8), 16) >>> 0,
        link: false,
      };
      rows.push({
        key: clip.id,
        next,
        motion,
        pending: pending.has(clip.id),
        shot: {
          kind: "video",
          label: ep.title + " · " + (i + 1),
          episodeId: ep.id,
          replaceClipId: clip.id,
          firstFrame: clip.asset,
          lastFrame: motion.link ? next : undefined,
          prompt: motion.prompt,
          seconds: motion.seconds,
          seed: motion.seed,
          lyrics: "",
        },
      });
    });
  }
  return rows;
}

export function editShot(
  p: Project,
  row: ShotRow,
  patch: Partial<ShotRow["motion"]>,
) {
  const timeline = p.timeline;
  const episode = timeline?.episodes.find((ep) => ep.id === row.shot.episodeId);
  if (!episode || !timeline) return timeline;
  return changeEpisode(timeline, episode.id, {
    clips: episode.clips.map((clip) =>
      clip.id === row.key
        ? { ...clip, motion: { ...row.motion, ...patch } }
        : clip,
    ),
  });
}

// 重试严格复用缺失项的设置，已被替换、移除或另有任务的分镜不再次提交。
export function missingShots(p: Project, job: MediaJob) {
  if (job.state !== "done" && job.state !== "error") return [];
  const available = shotRows(p, true);
  return (job.shots ?? []).filter(
    (shot, i) =>
      !job.received?.includes(i) &&
      validDraft(shot) &&
      available.some(
        (r) =>
          !r.pending &&
          r.key === shot.replaceClipId &&
          r.shot.episodeId === shot.episodeId &&
          r.shot.firstFrame === shot.firstFrame,
      ),
  );
}
