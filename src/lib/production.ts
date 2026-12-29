import type { Project } from "./creative.ts";
import {
  validDraft,
  type MediaDraft,
  type MediaJob,
  type Shot,
} from "./media-jobs.ts";
import {
  validPictures,
  type PicturePlan,
  type PictureJob,
  type PictureRow,
} from "./picture-plan.ts";
import { shotRows } from "./motion.ts";
import { boardPrompt } from "./storyboard.ts";

export type Work =
  | { kind: "pictures"; plan: PicturePlan }
  | { kind: "media"; draft: MediaDraft }
  | { kind: "shots"; shots: Shot[] };
export interface ProductionRow {
  id: string;
  project: Project;
  kind: Work["kind"];
  work?: Work;
  count: number;
  total: number;
  job?: PictureJob | MediaJob;
}

function pictureKey(row: PictureRow) {
  return JSON.stringify([row.target, row.prompt, row.seed, row.images]);
}

function mediaKey(d: MediaDraft) {
  return JSON.stringify([
    d.kind,
    d.prompt,
    d.lyrics,
    d.seconds,
    d.seed,
    d.episodeId,
    d.firstFrame,
    d.lastFrame,
    d.replaceClipId,
    d.images,
  ]);
}

function active(job: PictureJob | MediaJob) {
  return job.state === "waiting" || job.state === "paused";
}

// 同一张图的多个副本按次数匹配，防止同提示词和种子的重复条目被合并。
function remaining(p: Project, plan: PicturePlan) {
  const files = new Set(p.files.map((f) => f.name));
  const versions = new Set(
    p.files.map((f) => JSON.stringify([f.name, f.lastModified])),
  );
  const counts = new Map<string, number>();
  for (const job of p.pictureJobs ?? []) {
    if (job.width !== plan.width || job.height !== plan.height) continue;
    job.results?.forEach((r, i) => {
      if (
        !r ||
        !files.has(r.filename) ||
        (r.modified !== undefined &&
          !versions.has(JSON.stringify([r.filename, r.modified])))
      )
        return;
      const key = pictureKey(job.rows[i]);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    });
  }
  return plan.rows.filter((row) => {
    if (!row.enabled) return false;
    const key = pictureKey(row),
      n = counts.get(key) ?? 0;
    if (!n) return true;
    counts.set(key, n - 1);
    return false;
  });
}

export function productionRows(p: Project): ProductionRow[] {
  const rows: ProductionRow[] = [];
  function add(
    kind: Work["kind"],
    job: PictureJob | MediaJob | undefined,
    count: number,
    total: number,
    work?: Work,
  ) {
    if (!total && !job) return;
    rows.push({
      id: p.id + "." + kind,
      project: p,
      kind,
      count,
      total,
      job,
      work: job && active(job) ? undefined : work,
    });
  }
  const pictures = p.pictureJobs ?? [];
  const plan = p.picturePlan;
  const missing = plan ? remaining(p, plan) : [];
  const next = plan && { ...plan, rows: missing };
  add(
    "pictures",
    pictures.find(active) ?? pictures[0],
    missing.length,
    plan?.rows.filter((r) => r.enabled).length ?? 0,
    next && validPictures(next) ? { kind: "pictures", plan: next } : undefined,
  );
  const jobs = p.jobs ?? [];
  const singles = jobs.filter((j) => !j.shots);
  const draft = p.generation;
  const completed =
    draft &&
    singles.find(
      (j) =>
        j.state === "done" &&
        mediaKey(j) === mediaKey(draft) &&
        j.outputs?.some((name) => p.files.some((f) => f.name === name)),
    );
  const pending = singles.find(active);
  add(
    "media",
    pending ?? completed ?? singles[0],
    draft && !completed ? 1 : 0,
    draft ? 1 : 0,
    draft && !completed && validDraft(draft)
      ? { kind: "media", draft }
      : undefined,
  );
  if (p.kind === "film" || p.kind === "series") {
    const batches = jobs.filter((j) => j.shots);
    const clips = shotRows(p, true).filter((r) => !r.pending);
    const shots = clips.slice(0, 8).map((r) => r.shot);
    add(
      "shots",
      batches.find(active) ?? batches[0],
      shots.length,
      clips.length,
      shots.length && shots.every(validDraft)
        ? { kind: "shots", shots }
        : undefined,
    );
  }
  return rows;
}

export interface MotionIntent {
  episode: string;
  board: string;
  prompt: string;
  seconds: number;
  seed: number;
}

export function motionIntent(
  p: Project,
  plan: PicturePlan,
): MotionIntent[] | undefined {
  if (
    !plan.assign ||
    !p.timeline ||
    !["series", "film"].includes(p.kind) ||
    !plan.rows.length ||
    plan.rows.length > 8
  )
    return;
  const intents: MotionIntent[] = [];
  for (const row of plan.rows) {
    const target = row.target;
    if (target.kind !== "episode" || !target.shot) return;
    const ep = p.timeline.episodes.find((e) => e.id === target.id);
    const shot = ep?.board?.find((s) => s.id === target.shot);
    if (
      !shot ||
      !ep ||
      ep.clips.some((c) => c.boardId === shot.id) ||
      target.original !== boardPrompt(p, shot) ||
      shot.seconds < 4 ||
      shot.seconds > 15
    )
      return;
    intents.push({
      episode: target.id,
      board: target.shot,
      prompt: boardPrompt(p, shot, shot.motion.trim() || shot.still),
      seconds: shot.seconds,
      seed: row.seed,
    });
  }
  return intents;
}

// 仅接受本次实际回填的静图，分镜或运动参数改变时留给用户重新确认。
export function followUpShots(
  p: Project,
  job: PictureJob,
  images: Array<File | undefined>,
  intent: MotionIntent[],
) {
  if (job.state !== "done" || job.rows.length !== intent.length) return [];
  const rows = shotRows(p, true);
  const shots: Shot[] = [];
  for (const [i, expected] of intent.entries()) {
    if (!job.results?.[i]?.assigned || !images[i]) return [];
    const ep = p.timeline?.episodes.find((e) => e.id === expected.episode);
    const board = ep?.board?.find((b) => b.id === expected.board);
    const clip = ep?.clips.find((c) => c.boardId === expected.board);
    const shot = rows.find((r) => !r.pending && r.key === clip?.id)?.shot;
    if (
      !board ||
      board.seconds !== expected.seconds ||
      boardPrompt(p, board, board.motion.trim() || board.still) !==
        expected.prompt ||
      !shot ||
      p.files[shot.firstFrame] !== images[i] ||
      shot.lastFrame !== undefined ||
      shot.seconds !== expected.seconds ||
      shot.seed !== expected.seed ||
      shot.prompt !== expected.prompt ||
      !validDraft(shot)
    )
      return [];
    shots.push(shot);
  }
  return shots;
}

export function sameWork(a: ProductionRow, b: ProductionRow | undefined) {
  return (
    !!a.work &&
    !!b?.work &&
    a.id === b.id &&
    a.project.files === b.project.files &&
    JSON.stringify(a.work) === JSON.stringify(b.work)
  );
}
