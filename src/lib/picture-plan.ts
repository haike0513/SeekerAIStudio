import {
  cardImages,
  referencePrompt,
  type ImageReference,
} from "./reference-assets.ts";
import { boardPrompt, insertShot } from "./storyboard.ts";
import { visualPrompt, type Project } from "./creative.ts";
import { listOutputs, type ComfyAsset } from "./comfy-assets.ts";
import { mapPanels } from "./comic-layout.ts";
import { activeEpisode, changeEpisode, makeClip } from "./timeline.ts";
import { inspectStory } from "./story.ts";
import {
  eligibleCover,
  manuscript,
  manuscriptText,
  picturePath,
} from "./manuscript.ts";

export type Destination =
  | { kind: "library" }
  | { kind: "panel"; id: string; original: string }
  | { kind: "episode"; id: string; shot?: string; original?: string }
  | { kind: "scene"; name: string; body: string }
  | { kind: "chapter"; index: number; title: string };
export interface PictureRow {
  label: string;
  prompt: string;
  seed: number;
  target: Destination;
  enabled: boolean;
  images?: ImageReference[];
}
export interface PicturePlan {
  width: number;
  height: number;
  assign: boolean;
  rows: PictureRow[];
}
export interface PictureJob extends PicturePlan {
  id: string;
  nodes: string[];
  baseUrl: string;
  state: "waiting" | "paused" | "error" | "done";
  error?: string;
  results?: Array<{
    filename: string;
    assigned: boolean;
    modified?: number;
  } | null>;
}

export function pictureRow(
  prompt: string,
  label: string,
  target: Destination = { kind: "library" },
): PictureRow {
  return {
    prompt,
    label,
    target,
    enabled: true,
    seed: crypto.getRandomValues(new Uint32Array(1))[0],
  };
}

// 仅在用户建立清单时快照设定，之后的手动修改和复用不会重复拼接。
export function planPictures(p: Project): PicturePlan {
  const rows: PictureRow[] = [];
  const draft = p.drafts[3] || p.drafts[2] || p.drafts[1] || p.drafts[0];
  function add(text: string, label: string, target?: Destination) {
    if (text.trim())
      rows.push(pictureRow(visualPrompt(p, text.trim()), label, target));
  }
  const landscape = ["series", "film", "game"].includes(p.kind);
  if (p.kind === "comic" && p.comic) {
    p.comic.pages.forEach((s, i) =>
      s.panels.forEach((panel, j) => {
        if (panel.asset === null)
          add(panel.prompt, i + 1 + " · " + (j + 1), {
            kind: "panel",
            id: panel.id,
            original: panel.prompt,
          });
      }),
    );
  } else if (p.kind === "game") {
    const graph = inspectStory(p.drafts[3]);
    const assigned = sceneImages(
      p,
      graph.scenes.map((s) => s.name),
    );
    for (const [i, scene] of graph.scenes.entries()) {
      if (scene.name && assigned[i] === undefined)
        add(scene.body, scene.name, {
          kind: "scene",
          name: scene.name,
          body: scene.body,
        });
    }
  } else if (["novel", "ebook"].includes(p.kind) && p.drafts[3].trim()) {
    manuscript(p.drafts[3], p.name).forEach((c, index) => {
      if (!/^!\[.*?\]\(assets\//m.test(c.content))
        add(c.title + "\n" + c.content.slice(0, 600), c.title, {
          kind: "chapter",
          index,
          title: c.title,
        });
    });
  } else if (p.kind === "music") {
    add(draft, p.name);
  } else {
    const episode =
      p.timeline && landscape ? activeEpisode(p.timeline) : undefined;
    if (episode?.board?.length) {
      const used = new Set(episode.clips.map((c) => c.boardId));
      episode.board.forEach((shot, i) => {
        if (used.has(shot.id) || !shot.still.trim()) return;
        const prompt = boardPrompt(p, shot);
        rows.push(
          pictureRow(prompt, episode.title + " · " + (i + 1), {
            kind: "episode",
            id: episode.id,
            shot: shot.id,
            original: prompt,
          }),
        );
      });
    } else
      for (const line of (episode?.script ?? draft).split(/\r?\n/)) {
        if (/^#\s/.test(line)) continue;
        add(
          p.kind === "comic" ? line.split("／")[0] : line,
          (episode ? episode.title + " · " : "") + (rows.length + 1),
          episode ? { kind: "episode", id: episode.id } : undefined,
        );
      }
  }
  return {
    width: landscape ? 1152 : 1024,
    height: landscape ? 640 : 1024,
    assign: true,
    rows: rows.map((row, i) => ({ ...row, enabled: i < 24 })),
  };
}
export function pictureReferences(p: Project, target: Destination) {
  if (target.kind !== "episode" || !target.shot) return cardImages(p);
  const shot = p.timeline?.episodes
    .find((e) => e.id === target.id)
    ?.board?.find((s) => s.id === target.shot);
  return cardImages(p, shot?.refs ?? []);
}

export function remapPictures<T extends PicturePlan>(
  plan: T,
  before: File[],
  after: File[],
): T {
  return {
    ...plan,
    rows: plan.rows.map((r) =>
      r.images
        ? {
            ...r,
            images: r.images.map((ref) => ({
              ...ref,
              asset: after.indexOf(before[ref.asset]),
            })),
          }
        : r,
    ),
  };
}

export function validPictures(plan: PicturePlan) {
  const rows = plan.rows.filter((row) => row.enabled);
  if (rows.some((r) => r.images)) {
    const assets = new Set(
      rows.flatMap((r) => r.images?.map((ref) => ref.asset) ?? []),
    );
    if (
      rows.length > 8 ||
      assets.size > 24 ||
      plan.width % 32 ||
      plan.height % 32 ||
      !rows.every(
        (r) =>
          r.images?.length &&
          r.images.length <= 9 &&
          r.images.every(
            (ref) => Number.isInteger(ref.asset) && ref.asset >= 0,
          ),
      )
    )
      return false;
  }
  return (
    rows.length > 0 &&
    rows.length <= 24 &&
    rows.every(
      (r) =>
        r.prompt.trim() &&
        !r.prompt.startsWith("$") &&
        new TextEncoder().encode(referencePrompt(r)).length <= 16000 &&
        Number.isInteger(r.seed) &&
        r.seed >= 0 &&
        r.seed <= 0xffffffff,
    ) &&
    [plan.width, plan.height].every(
      (v) => Number.isInteger(v) && v >= 256 && v <= 1536 && v % 16 === 0,
    ) &&
    plan.width * plan.height <= 1572864
  );
}

export function sceneImages(p: Project, names: string[]) {
  const candidates = p.files
    .map((f, i) => (f.type.startsWith("image/") ? i : -1))
    .filter((n) => n >= 0);
  if (!p.scenePictures)
    return names.map((_, i): number | undefined => candidates[i]);
  const bindings = new Map(p.scenePictures.map((a) => [a.name, a.asset]));
  return names.map((name) => bindings.get(name));
}
export function sceneBindings(p: Project, names: string[]) {
  const mapped = sceneImages(p, names);
  const distinct = new Set<string>();
  return names.flatMap((name, i) => {
    if (!name || distinct.has(name) || mapped[i] === undefined) return [];
    distinct.add(name);
    return [{ name, asset: mapped[i]! }];
  });
}
export function readScenePictures(input: unknown, p: Project) {
  if (input === undefined) return;
  if (p.kind !== "game" || !Array.isArray(input)) throw Error("scenePictures");
  const names = new Set<string>();
  return input.map((record): { name: string; asset: number } => {
    if (!record || typeof record !== "object") throw Error("scene");
    const { name, asset } = record as Record<string, unknown>;
    if (
      typeof name !== "string" ||
      !name ||
      names.has(name) ||
      typeof asset !== "number" ||
      !Number.isInteger(asset) ||
      !p.files[asset]?.type.startsWith("image/")
    )
      throw Error("scene");
    names.add(name);
    return { name, asset };
  });
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : {};
}

// 只恢复可编辑清单，不能通过项目包引入任务编号、服务地址或自动提交。
export function readPicturePlan(value: unknown): PicturePlan | undefined {
  if (value === undefined) return;
  const { width, height, assign, rows } = record(value);
  if (
    typeof width !== "number" ||
    typeof height !== "number" ||
    ![width, height].every(
      (v) => Number.isInteger(v) && v >= 256 && v <= 1536 && v % 16 === 0,
    ) ||
    width * height > 1572864 ||
    typeof assign !== "boolean" ||
    !Array.isArray(rows)
  )
    throw Error("picture plan");
  return {
    width,
    height,
    assign,
    rows: rows.map((raw): PictureRow => {
      const { prompt, label, seed, enabled, target, images } = record(raw);
      if (
        typeof prompt !== "string" ||
        typeof label !== "string" ||
        typeof enabled !== "boolean" ||
        typeof seed !== "number" ||
        !Number.isInteger(seed) ||
        seed < 0 ||
        seed > 0xffffffff
      )
        throw Error("picture row");
      const row: Omit<PictureRow, "target"> = { prompt, label, seed, enabled };
      if (images !== undefined) {
        if (!Array.isArray(images)) throw Error("picture references");
        row.images = images.map((raw) => {
          const { kind, name, asset } = record(raw);
          if (
            (kind !== "character" && kind !== "place" && kind !== "style") ||
            typeof name !== "string" ||
            typeof asset !== "number" ||
            !Number.isSafeInteger(asset) ||
            asset < -1
          )
            throw Error("picture reference");
          return { kind, name, asset };
        });
      }
      const { kind, id, name, body, original, index, title } = record(target);
      if (kind === "library") return { ...row, target: { kind } };
      if (kind === "episode" && typeof id === "string") {
        const { shot } = record(target);
        if (shot === undefined) return { ...row, target: { kind, id } };
        if (typeof shot === "string" && shot && typeof original === "string")
          return { ...row, target: { kind, id, shot, original } };
        throw Error("storyboard target");
      }
      if (
        kind === "panel" &&
        typeof id === "string" &&
        typeof original === "string"
      )
        return { ...row, target: { kind, id, original } };
      if (
        kind === "scene" &&
        typeof name === "string" &&
        typeof body === "string"
      )
        return { ...row, target: { kind, name, body } };
      if (
        kind === "chapter" &&
        typeof title === "string" &&
        typeof index === "number" &&
        Number.isSafeInteger(index) &&
        index >= 0
      )
        return { ...row, target: { kind, index, title } };
      throw Error("picture target");
    }),
  };
}
// 从编译器返回的保存节点逐个提取正式输出。失败时已完成的分支仍可使用。
export function pictureOutputs(
  history: Record<string, unknown>,
  job: PictureJob,
) {
  if (!Object.prototype.hasOwnProperty.call(history, job.id)) return;
  const entry = record(history[job.id]),
    status = record(entry.status);
  if (
    !status.completed &&
    status.status_str !== "success" &&
    status.status_str !== "error"
  )
    return;
  const outputs = record(entry.outputs);
  const assets = job.nodes.map((node): ComfyAsset | undefined =>
    listOutputs({ job: { outputs: { image: outputs[node] } } }).find((a) =>
      /\.(png|jpe?g|webp)$/i.test(a.filename),
    ),
  );
  const error = Array.isArray(status.messages)
    ? status.messages.find(
        (m) => Array.isArray(m) && m[0] === "execution_error",
      )
    : undefined;
  const reason = record(error?.[1]).exception_message;
  return {
    assets,
    reason: typeof reason === "string" ? reason.slice(0, 400) : undefined,
  };
}

export function completePictures(
  project: Project,
  job: PictureJob,
  images: Array<File | undefined>,
  error?: string,
): Project {
  if (
    !project.pictureJobs?.some(
      (j) => j.id === job.id && j.state === "waiting",
    ) ||
    images.length !== job.rows.length
  )
    return project;
  const p = { ...project, files: project.files.slice() };
  const scenes = p.kind === "game" ? inspectStory(p.drafts[3]).scenes : [];
  if (
    p.kind === "game" &&
    !p.scenePictures &&
    scenes.length &&
    images.some(Boolean)
  )
    p.scenePictures = sceneBindings(
      p,
      scenes.map((s) => s.name),
    );
  const chapters = ["novel", "ebook"].includes(p.kind)
    ? manuscript(p.drafts[3], p.name)
    : [];
  const results = images.map((file, i) => {
    if (!file) return null;
    const asset = p.files.length;
    const target = job.rows[i].target;
    let assigned = false;
    if (job.assign)
      switch (target.kind) {
        case "panel":
          if (p.comic)
            p.comic = mapPanels(p.comic, (panel) => {
              if (
                panel.id !== target.id ||
                panel.asset !== null ||
                panel.prompt !== target.original
              )
                return panel;
              assigned = true;
              return { ...panel, asset };
            });
          break;
        case "episode": {
          const episode = p.timeline?.episodes.find((e) => e.id === target.id);
          if (episode && p.timeline) {
            const clip = {
              ...makeClip(asset, file, null),
              prompt: job.rows[i].prompt,
            };
            const clips = target.shot
              ? insertShot(
                  p,
                  episode,
                  target.shot,
                  clip,
                  job.rows[i].seed,
                  target.original,
                )
              : [...episode.clips, clip];
            if (!clips) break;
            p.timeline = changeEpisode(p.timeline, episode.id, { clips });
            assigned = true;
          }
          break;
        }
        case "scene": {
          const matching = scenes.filter((s) => s.name === target.name);
          if (
            matching.length === 1 &&
            matching[0].body === target.body &&
            !p.scenePictures?.some((a) => a.name === target.name)
          ) {
            const old = p.scenePictures ?? [];
            p.scenePictures = [...old, { name: target.name, asset }];
            assigned = true;
          }
          break;
        }
        case "chapter": {
          const c = chapters[target.index];
          if (
            c?.title === target.title &&
            eligibleCover(file) &&
            !/^!\[.*?\]\(assets\//m.test(c.content)
          ) {
            c.content =
              "![" +
              c.title.replace(/\]/g, "）") +
              "](" +
              picturePath(file, asset) +
              ")\n\n" +
              c.content;
            assigned = true;
          }
          break;
        }
      }
    p.files.push(file);
    return { filename: file.name, assigned, modified: file.lastModified };
  });
  if (chapters.length && results.some((r) => r?.assigned))
    p.drafts = [...p.drafts.slice(0, 3), manuscriptText(chapters)];
  p.pictureJobs = project.pictureJobs.map((j) =>
    j.id === job.id
      ? {
          ...j,
          state: results.every(Boolean) ? "done" : "error",
          results,
          error,
        }
      : j,
  );
  return p;
}
