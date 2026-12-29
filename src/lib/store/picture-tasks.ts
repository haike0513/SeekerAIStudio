import { encodeFrame } from "@/lib/encode-frame";
import { referencePrompt } from "@/lib/reference-assets";
import type { Project } from "@/lib/creative";
import {
  completePictures,
  remapPictures,
  pictureOutputs,
  validPictures,
  type PicturePlan,
  type PictureJob,
} from "@/lib/picture-plan";
import { generateProjectPictures, isTauriRuntime } from "@/lib/tauri";
import {
  fetchComfyUIImageDataUrl,
  getComfyUIHistory,
  toolStore,
} from "@/lib/tools";
import { taskStore } from "./task-store";
import { toastStore } from "@/lib/toast";
import { useI18n } from "@/lib/i18n";

const { t } = useI18n();
export type PictureCallback = (
  job: PictureJob | undefined,
  images: Array<File | undefined>,
) => void;
export function pictureTasks(
  find: (id: string) => Project | undefined,
  save: (p: Project) => Promise<boolean>,
) {
  const watchers = new Map<string, AbortController>();
  function stop(id: string, job: PictureJob) {
    watchers.get(id + ":" + job.id)?.abort();
  }
  function update(id: string, job: PictureJob) {
    const p = find(id);
    const current = p?.pictureJobs?.find((j) => j.id === job.id);
    if (!p || !current || current.state === "done" || current.state === "error")
      return;
    void save({
      ...p,
      pictureJobs: p.pictureJobs?.map((j) =>
        j.id === job.id ? { ...job, rows: current.rows } : j,
      ),
    });
  }
  function pause(id: string, job: PictureJob) {
    stop(id, job);
    update(id, { ...job, state: "paused" });
  }
  async function watch(id: string, job: PictureJob, onReady?: PictureCallback) {
    const key = id + ":" + job.id;
    stop(id, job);
    const controller = new AbortController();
    watchers.set(key, controller);
    const { signal } = controller;
    const name = find(id)?.name;
    const task = taskStore.start(t("pictures.tracking"), name);
    let failure = "";
    try {
      const end = Date.now() + 3600000;
      while (!signal.aborted && Date.now() < end) {
        const config = toolStore.state.comfyui;
        if (!config.enabled || config.baseUrl !== job.baseUrl)
          throw Error(t("projects.engine"));
        const result = pictureOutputs(
          await getComfyUIHistory(job.baseUrl, job.id),
          job,
        );
        if (signal.aborted) return;
        if (!result) {
          await new Promise((resolve) => setTimeout(resolve, 4000));
          continue;
        }
        const images: Array<File | undefined> = [];
        for (const item of result.assets) {
          if (!item) {
            images.push(undefined);
            continue;
          }
          const url = await fetchComfyUIImageDataUrl(
            job.baseUrl,
            item.filename,
            item.subfolder,
          );
          if (signal.aborted) return;
          const blob = await (await fetch(url, { signal })).blob();
          if (!blob.size || !/^image\/(png|jpeg|webp)$/.test(blob.type))
            throw Error(t("projects.failed"));
          images.push(new File([blob], item.filename, { type: blob.type }));
        }
        const p = find(id);
        if (!p || signal.aborted) return;
        if (images.some((img) => !img))
          failure = result.reason || t("pictures.partial");
        const merged = completePictures(p, job, images, failure);
        if (merged === p) return;
        if (!(await save(merged))) {
          failure = t("projects.failed");
          return;
        }
        if (!signal.aborted && onReady) {
          const finished = merged.pictureJobs?.find((j) => j.id === job.id);
          onReady(finished, images);
          onReady = undefined;
        }
        if (failure) toastStore.error(t("pictures.partial"), name);
        else toastStore.success(t("projects.saved"), name);
        return;
      }
      if (!signal.aborted) throw Error(t("projects.resumeHint"));
    } catch (e) {
      if (signal.aborted) return;
      failure = String(e);
      update(id, { ...job, state: "paused", error: failure });
      toastStore.error(t("projects.resumeHint"), name);
    } finally {
      onReady?.(undefined, []);
      if (watchers.get(key) === controller) watchers.delete(key);
      taskStore.finish(task, failure ? "error" : "done", failure || name);
    }
  }
  function resume(id: string, job: PictureJob) {
    const current = find(id)?.pictureJobs?.find((j) => j.id === job.id);
    if (current?.state !== "paused") return;
    const next: PictureJob = { ...current, state: "waiting", error: undefined };
    update(id, next);
    void watch(id, next);
  }
  async function submit(
    id: string,
    plan: PicturePlan,
    dryRun: boolean,
    onReady?: PictureCallback,
  ) {
    const baseUrl = toolStore.state.comfyui.baseUrl;
    if (
      !find(id) ||
      !toolStore.state.comfyui.enabled ||
      !isTauriRuntime() ||
      !validPictures(plan)
    )
      throw Error(t("pictures.invalid"));
    const rows = plan.rows.filter((r) => r.enabled);
    const project = find(id)!;
    const assets = [
      ...new Set(rows.flatMap((r) => r.images?.map((ref) => ref.asset) ?? [])),
    ];
    const references: string[] = [];
    for (const index of assets) {
      const data = await encodeFrame(project, index, true);
      if (!data) throw Error(t("projects.frameMissing"));
      references.push(data);
    }
    if (!find(id)) return;
    const ticket = await generateProjectPictures({
      baseUrl,
      dryRun,
      width: plan.width,
      height: plan.height,
      references,
      items: rows.map((row) => ({
        prompt: referencePrompt(row),
        seed: row.seed,
        images: row.images?.map((ref) => assets.indexOf(ref.asset)) ?? [],
      })),
    });
    const p = find(id);
    if (!p) return;
    if (
      ticket.nodes.length !== rows.length ||
      new Set(ticket.nodes).size !== rows.length ||
      ticket.nodes.some((n) => !/^\d+$/.test(n))
    )
      throw Error(t("projects.generationFailed"));
    if (dryRun) {
      toastStore.success(t("projects.validated"), p.name);
      return;
    }
    if (!ticket.id || !/^[-\w]+$/.test(ticket.id))
      throw Error(t("projects.generationFailed"));
    const job: PictureJob = {
      ...remapPictures({ ...plan, rows }, project.files, p.files),
      baseUrl,
      id: ticket.id,
      nodes: ticket.nodes,
      state: "waiting",
    };
    await save({ ...p, pictureJobs: [job, ...(p.pictureJobs ?? [])] });
    if (
      find(id)?.pictureJobs?.some(
        (j) => j.id === job.id && j.state === "waiting",
      )
    )
      void watch(id, job, onReady);
    else onReady?.(undefined, []);
  }
  return { pause, resume, watch, stop, submit };
}
