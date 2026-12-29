import { encodeFrame } from "@/lib/encode-frame";
import { remapPictures as remapPicturePlan } from "@/lib/picture-plan";
import { remapCards, referencePrompt } from "@/lib/reference-assets";
import { createSignal } from "solid-js";
import { useI18n } from "@/lib/i18n";
import type { Project } from "@/lib/creative";
import {
  mergeJob,
  remapJob,
  remapFrames,
  type Shot,
  validDraft,
  readMediaResult,
  type MediaDraft,
  type MediaJob,
} from "@/lib/media-jobs";
import { projectsDB } from "@/lib/project-storage";
import { remapBook } from "@/lib/comic-layout";
import { remapPublication, remapPictures } from "@/lib/manuscript";
import { makeClip, remapTimeline, type Clip } from "@/lib/timeline";
import { clipFromFile } from "@/lib/timeline-player";
import {
  generateProjectShots,
  generateProjectMedia,
  isTauriRuntime,
} from "@/lib/tauri";
import {
  getComfyUIHistory,
  fetchComfyUIImageDataUrl,
  toolStore,
} from "@/lib/tools";
import { toastStore } from "@/lib/toast";
import { taskStore } from "./task-store";
import { pictureTasks } from "./picture-tasks";
import { followUpShots, type MotionIntent } from "@/lib/production";
import type { PicturePlan } from "@/lib/picture-plan";

const { t } = useI18n();
const [items, setItems] = createSignal<Project[]>([]);
const [failed, setFailed] = createSignal(false);
const [submitting, setSubmitting] = createSignal<string[]>([]);
// 连续制作仅对当前会话有效，恢复历史任务不会自动发起新的推理。
const [following, setFollowing] = createSignal<string[]>([]);
const pendingMotion = new Map<string, MotionIntent[]>();
function cancelMotion(id: string) {
  pendingMotion.delete(id);
  setFollowing([...pendingMotion.keys()]);
}

const records = new Map<string, Project>();
const watches = new Map<string, AbortController>();
let loading: Promise<void> | undefined;
const pictures = pictureTasks((id) => records.get(id), save);

function save(p: Project) {
  records.set(p.id, p);
  setItems([...records.values()]);
  return projectsDB(p)
    .then(() => true)
    .catch(() => {
      setFailed(true);
      return false;
    });
}

async function addAdaptations(projects: Project[]) {
  if (!projects.length || projects.some((p) => records.has(p.id))) return false;
  try {
    await projectsDB(projects);
    for (const p of projects) records.set(p.id, p);
    setItems([...records.values()]);
    return true;
  } catch {
    return false;
  }
}

function edit(id: string, changes: Partial<Project>) {
  const p = records.get(id);
  if (p?.scenePictures && changes.files && !changes.scenePictures) {
    const files = changes.files;
    changes = {
      ...changes,
      scenePictures: p.scenePictures.flatMap(({ name, asset }) => {
        const next = files.indexOf(p.files[asset]);
        return next < 0 ? [] : [{ name, asset: next }];
      }),
    };
  }
  if (
    p &&
    changes.files &&
    !changes.drafts &&
    ["novel", "ebook"].includes(p.kind) &&
    changes.files.length <= p.files.length
  ) {
    changes = {
      ...changes,
      drafts: [...p.drafts.slice(0, 3), remapPictures(p, changes.files)],
    };
  }
  if (p?.publication && changes.files && !changes.publication) {
    changes = {
      ...changes,
      publication: remapPublication(p.publication, p.files, changes.files),
    };
  }
  if (p?.comic && changes.files && !changes.comic) {
    changes = { ...changes, comic: remapBook(p.comic, p.files, changes.files) };
  }
  if (p && changes.files) {
    const files = changes.files;
    changes = {
      ...changes,
      references:
        changes.references ??
        (p.references && remapCards(p.references, p.files, files)),
      generation:
        changes.generation ??
        (p.generation && remapFrames(p.generation, p.files, files)),
      picturePlan:
        changes.picturePlan ??
        (p.picturePlan && remapPicturePlan(p.picturePlan, p.files, files)),
      pictureJobs:
        changes.pictureJobs ??
        p.pictureJobs?.map((j) => remapPicturePlan(j, p.files, files)),
      jobs: changes.jobs ?? p.jobs?.map((j) => remapJob(j, p.files, files)),
    };
  }
  if (p?.timeline && changes.files && !changes.timeline) {
    changes = {
      ...changes,
      timeline: remapTimeline(p.timeline, p.files, changes.files),
    };
  }
  if (p) save({ ...p, ...changes });
}

function load() {
  return (loading ??= projectsDB()
    .then((list) => {
      list.forEach((p) => records.set(p.id, p));
      setItems(list);
      if (isTauriRuntime())
        for (const p of list) {
          for (const job of p.pictureJobs ?? [])
            if (job.state === "waiting") void pictures.watch(p.id, job);
          for (const job of p.jobs ?? [])
            if (job.state === "waiting") void watch(p.id, job);
        }
    })
    .catch((err) => {
      setFailed(true);
      loading = undefined;
      throw err;
    }));
}

async function remove(id: string) {
  if (submitting().includes(id)) return false;
  const p = records.get(id);
  if (!p) return false;
  for (const job of p.pictureJobs ?? []) pictures.stop(id, job);
  for (const job of p.jobs ?? []) watches.get(id + ":" + job.id)?.abort();
  cancelMotion(id);
  records.delete(id);
  try {
    await projectsDB(id);
    setItems([...records.values()]);
    return true;
  } catch {
    records.set(id, p);
    setFailed(true);
    return false;
  }
}

function update(
  id: string,
  job: MediaJob,
  files: File[] = [],
  clips: Clip[] = [],
) {
  const p = records.get(id);
  if (!p) return;
  const merged = mergeJob(p, job, files, clips);
  if (merged !== p) save(merged);
}

function pause(id: string, job: MediaJob) {
  watches.get(id + ":" + job.id)?.abort();
  update(id, { ...job, state: "paused" });
}

function resume(id: string, job: MediaJob) {
  const next: MediaJob = { ...job, state: "waiting", error: undefined };
  update(id, next);
  void watch(id, next);
}

async function watch(id: string, job: MediaJob) {
  const key = id + ":" + job.id;
  const controller = new AbortController();
  watches.get(key)?.abort();
  watches.set(key, controller);
  const { signal } = controller;
  const name = records.get(id)?.name;
  const task = taskStore.start(t("projects.tracking"), name);
  let failure = "";
  try {
    const end = Date.now() + 3600000;
    while (!signal.aborted && Date.now() < end) {
      if (
        !toolStore.state.comfyui.enabled ||
        toolStore.state.comfyui.baseUrl !== job.baseUrl
      )
        throw Error(t("projects.engine"));
      const history = await getComfyUIHistory(job.baseUrl, job.id);
      if (signal.aborted) return;
      const result = readMediaResult(history, job);
      if (result.status === "waiting") {
        await new Promise((resolve) => setTimeout(resolve, 4000));
        continue;
      }
      if (result.status === "failed" || result.status === "empty") {
        failure =
          result.status === "empty"
            ? t("projects.noOutputs")
            : result.detail || t("projects.generationFailed");
        update(id, { ...job, state: "error", error: failure });
        toastStore.error(t("projects.generationFailed"), failure);
        return;
      }
      const files: File[] = [];
      for (const output of result.outputs) {
        const url = await fetchComfyUIImageDataUrl(
          job.baseUrl,
          output.filename,
          output.subfolder,
        );
        if (signal.aborted) return;
        const blob = await (await fetch(url, { signal })).blob();
        if (
          !blob.size ||
          !blob.type.startsWith(job.kind === "music" ? "audio/" : "video/")
        )
          throw Error(t("projects.failed"));
        files.push(new File([blob], output.filename, { type: blob.type }));
      }
      if (signal.aborted) return;
      let clips: Clip[] = [];
      const project = records.get(id);
      if (
        project?.timeline &&
        (job.shots ||
          project.timeline.episodes.some((e) => e.id === job.episodeId)) &&
        (project.kind !== "music" || job.kind === "music")
      ) {
        try {
          clips = await Promise.all(
            files.map((f, i) =>
              clipFromFile(f, i, signal).catch((err: unknown) => {
                if (!job.shots) throw err;
                toastStore.error(t("timeline.probeFailed"));
                return makeClip(i, f, null);
              }),
            ),
          );
        } catch {
          if (signal.aborted) return;
          toastStore.error(t("timeline.probeFailed"));
        }
      }
      if (signal.aborted) return;
      if (job.shots && result.received?.length !== job.shots.length)
        failure = result.detail || t("motion.partial");
      update(
        id,
        {
          ...job,
          state: "done",
          received: result.received,
          error: failure || undefined,
          outputs: files.map((f) => f.name),
        },
        files,
        clips,
      );
      if (failure) toastStore.error(t("motion.partial"), name);
      else toastStore.success(t("projects.saved"), name);
      return;
    }
    if (!signal.aborted) throw Error(t("projects.resumeHint"));
  } catch (err) {
    if (signal.aborted) return;
    failure = String(err);
    update(id, { ...job, state: "paused", error: failure });
    toastStore.error(t("projects.resumeHint"), name);
  } finally {
    if (watches.get(key) === controller) watches.delete(key);
    taskStore.finish(task, failure ? "error" : "done", failure || name);
  }
}

async function submit(
  id: string,
  draft: MediaDraft,
  dryRun: boolean,
  shots?: Shot[],
) {
  const p = records.get(id);
  if (
    !p ||
    submitting().includes(id) ||
    !isTauriRuntime() ||
    !toolStore.state.comfyui.enabled
  )
    return;
  const baseUrl = toolStore.state.comfyui.baseUrl;
  const task = taskStore.start(t("projects.preflight"), p.name);
  setSubmitting((list) => [...list, id]);
  try {
    const list = shots ?? [draft];
    if (!list.length || list.length > 8 || !list.every(validDraft))
      throw Error(t("projects.failed"));
    const requests = [];
    const encoded = new Map<number, string>();
    for (const row of list) {
      const referencePngs: string[] = [];
      for (const ref of row.images ?? []) {
        const png =
          encoded.get(ref.asset) ?? (await encodeFrame(p, ref.asset, true));
        if (!png) throw Error(t("projects.frameMissing"));
        encoded.set(ref.asset, png);
        referencePngs.push(png);
      }
      const firstPng = row.images
        ? undefined
        : await encodeFrame(p, row.firstFrame);
      const lastPng = await encodeFrame(p, row.lastFrame);
      requests.push({
        ...row,
        prompt: referencePrompt(row),
        baseUrl,
        dryRun,
        firstPng,
        lastPng,
        referencePngs,
      });
    }
    const ticket = shots ? await generateProjectShots(requests) : undefined;
    const promptId = shots
      ? ticket?.id
      : await generateProjectMedia(requests[0]);
    if (
      shots &&
      (!ticket ||
        ticket.nodes.length !== shots.length ||
        new Set(ticket.nodes).size !== shots.length)
    )
      throw Error(t("projects.generationFailed"));
    if (dryRun) {
      toastStore.success(t("projects.validated"), p.name);
    } else {
      if (!promptId || !/^[a-zA-Z0-9_-]+$/.test(promptId))
        throw Error(t("projects.generationFailed"));
      const job = remapJob(
        {
          ...draft,
          shots,
          nodes: ticket?.nodes,
          id: promptId,
          baseUrl,
          state: "waiting",
        },
        p.files,
        records.get(id)?.files ?? [],
      );
      edit(id, { jobs: [job, ...(records.get(id)?.jobs ?? [])] });
      void watch(id, job);
    }
    taskStore.finish(task);
  } catch (err) {
    toastStore.error(t("projects.generationFailed"), String(err));
    taskStore.finish(task, "error", String(err));
    throw err;
  } finally {
    setSubmitting((list) => list.filter((key) => key !== id));
  }
}

async function submitPictures(
  id: string,
  plan: PicturePlan,
  dryRun: boolean,
  intent?: MotionIntent[],
) {
  if (submitting().includes(id)) return;
  setSubmitting((list) => [...list, id]);
  const task = taskStore.start(t("projects.preflight"), records.get(id)?.name);
  try {
    if (intent && !dryRun) {
      pendingMotion.set(id, intent);
      setFollowing([...pendingMotion.keys()]);
    }
    await pictures.submit(
      id,
      plan,
      dryRun,
      intent && !dryRun
        ? (job, images) => {
            if (pendingMotion.get(id) !== intent) return;
            cancelMotion(id);
            const p = records.get(id);
            if (!p || !job) return;
            const shots = followUpShots(p, job, images, intent);
            if (
              !shots.length ||
              submitting().includes(id) ||
              !toolStore.state.comfyui.enabled ||
              job.baseUrl !== toolStore.state.comfyui.baseUrl
            ) {
              toastStore.error(t("production.notContinued"), p.name);
              return;
            }
            // submit 已负责展示出错原因，静图任务的完成状态不受影响。
            void submit(id, shots[0], false, shots).catch(() => {});
          }
        : undefined,
    );
    taskStore.finish(task);
  } catch (e) {
    if (intent) cancelMotion(id);
    taskStore.finish(task, "error", String(e));
    throw e;
  } finally {
    setSubmitting((list) => list.filter((item) => item !== id));
  }
}

export const creativeStore = {
  addAdaptations,
  submitPictures,
  following,
  cancelMotion,
  pausePictures: (id: string, job: Parameters<typeof pictures.pause>[1]) => {
    cancelMotion(id);
    pictures.pause(id, job);
  },
  resumePictures: pictures.resume,
  items,
  failed,
  submitting,
  load,
  save,
  edit,
  remove,
  submit,
  pause,
  resume,
};
