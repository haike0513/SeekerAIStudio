import { createEffect, createSignal, createMemo, For, Show } from "solid-js";
import { imageReferences } from "@/lib/reference-assets";
import VideoReferences from "./VideoReferences";
import { useNavigate } from "@solidjs/router";
import { AudioLines, Film, RefreshCw } from "@lucide/solid";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n";
import { creativeStore } from "@/lib/store/creative-store";
import { isTauriRuntime } from "@/lib/tauri";
import { toolStore } from "@/lib/tools";
import type { Project } from "@/lib/creative";
import { draftFor, validDraft, type MediaDraft } from "@/lib/media-jobs";

const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
const small =
  "rounded-lg border px-3 py-2 text-sm hover:bg-muted disabled:opacity-50";
const field =
  "w-full rounded-lg border bg-background p-3 text-sm focus-visible:ring-primary";
export default function ProjectGeneration(props: { project: Project }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [error, setError] = createSignal<{ id: string; message: string }>();
  const initial = createMemo(() => props.project.id);
  const seed = createMemo(() => {
    initial();
    return randomSeed();
  });
  const draft = createMemo(
    () =>
      props.project.generation ??
      draftFor(
        props.project,
        props.project.kind === "music" ? "music" : "video",
        seed(),
      ),
  );
  const busy = () => creativeStore.submitting().includes(props.project.id);
  const enabled = () => isTauriRuntime() && toolStore.state.comfyui.enabled;
  function edit(change: Partial<MediaDraft>) {
    creativeStore.edit(props.project.id, {
      generation: { ...draft(), ...change },
    });
    setError(undefined);
  }
  function reset(kind: MediaDraft["kind"]) {
    edit({
      ...draftFor(props.project, kind, randomSeed()),
      episodeId: undefined,
      images: undefined,
      firstFrame: undefined,
      lastFrame: undefined,
      replaceClipId: undefined,
    });
  }
  async function submit(dryRun: boolean) {
    const id = props.project.id;
    const request = draft();
    setError(undefined);
    try {
      creativeStore.edit(id, { generation: request });
      await creativeStore.submit(id, request, dryRun);
    } catch (e) {
      setError({ id, message: String(e) });
    }
  }
  return (
    <section
      id="project-generation"
      class="space-y-3 rounded-xl border bg-background/70 p-4"
    >
      <h4 class="text-sm font-semibold">{t("projects.generateLocal")}</h4>
      <Show
        when={enabled()}
        fallback={
          <div class="space-y-2">
            <p class="text-sm text-muted-foreground">
              {t("projects.enableComfy")}
            </p>
            <button class={small} onClick={() => navigate("/models")}>
              {t("projects.model")}
            </button>
          </div>
        }
      >
        <div class="flex flex-wrap gap-2">
          <For each={["music", "video"] as const}>
            {(kind) => (
              <button
                class={
                  small +
                  " flex items-center gap-2 aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-primary"
                }
                aria-pressed={draft().kind === kind ? "true" : "false"}
                onClick={() => {
                  if (draft().kind !== kind) reset(kind);
                }}
              >
                <Show when={kind === "music"} fallback={<Film size={16} />}>
                  <AudioLines size={16} />
                </Show>
                {t(kind === "music" ? "projects.music" : "projects.videoClip")}
              </button>
            )}
          </For>
          <button
            class={small + " ml-auto"}
            onClick={() => reset(draft().kind)}
          >
            {t("projects.refreshDraft")}
          </button>
        </div>
        <p class="text-xs text-muted-foreground">
          {t(
            draft().kind === "music"
              ? "projects.musicInfo"
              : "projects.videoInfo",
          )}
        </p>
        <Show when={draft().kind === "video"}>
          <Show
            when={
              draft().images || imageReferences(props.project, draft()).length
            }
          >
            <div class="flex flex-wrap items-center gap-2">
              <label class="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={!!draft().images}
                  onChange={(e) =>
                    edit({
                      images: e.currentTarget.checked
                        ? imageReferences(props.project, draft())
                        : undefined,
                      lastFrame: undefined,
                    })
                  }
                />
                {t("resources.mode")}
              </label>
              <Show when={draft().images}>
                <button
                  class={small}
                  onClick={() =>
                    edit({ images: imageReferences(props.project, draft()) })
                  }
                >
                  {t("resources.refresh")}
                </button>
              </Show>
            </div>
          </Show>
          <Show
            when={draft().images}
            fallback={
              <div class="grid gap-3 sm:grid-cols-2">
                <For each={["firstFrame", "lastFrame"] as const}>
                  {(slot) => {
                    const index = () => draft()[slot];
                    const [url, setUrl] = createSignal("");
                    createEffect(
                      () => props.project.files[index() ?? -1],
                      (file) => {
                        const src = file ? URL.createObjectURL(file) : "";
                        setUrl(src);
                        return () => {
                          if (src) URL.revokeObjectURL(src);
                        };
                      },
                    );
                    return (
                      <label class="min-w-0 space-y-1 text-sm">
                        {t(`projects.${slot}` as const)}
                        <select
                          aria-label={t(`projects.${slot}` as const)}
                          class={field}
                          disabled={
                            slot === "lastFrame" &&
                            draft().firstFrame === undefined
                          }
                          value={index() ?? ""}
                          onChange={(e) => {
                            const n = e.currentTarget.value;
                            const value = n === "" ? undefined : Number(n);
                            edit(
                              slot === "firstFrame"
                                ? {
                                    firstFrame: value,
                                    lastFrame:
                                      value === undefined
                                        ? undefined
                                        : draft().lastFrame,
                                    replaceClipId: undefined,
                                  }
                                : { lastFrame: value },
                            );
                          }}
                        >
                          <option value="">{t("projects.noFrame")}</option>
                          <Show when={index() === -1}>
                            <option value="-1" selected disabled>
                              {t("projects.frameMissing")}
                            </option>
                          </Show>
                          <For each={props.project.files}>
                            {(file, i) => (
                              <Show when={file.type.startsWith("image/")}>
                                <option value={i()} selected={index() === i()}>
                                  {i() + 1}. {file.name}
                                </option>
                              </Show>
                            )}
                          </For>
                        </select>
                        <Show when={url()}>
                          <img
                            class="aspect-[9/5] w-36 rounded-lg object-cover"
                            src={url()}
                            alt=""
                          />
                        </Show>
                      </label>
                    );
                  }}
                </For>
              </div>
            }
          >
            <p class="text-xs text-muted-foreground">{t("resources.hint")}</p>
            <VideoReferences
              files={props.project.files}
              images={draft().images ?? []}
              onRemove={(index) =>
                edit({ images: draft().images?.filter((_, i) => i !== index) })
              }
            />
          </Show>
          <Show when={draft().firstFrame !== undefined && !draft().images}>
            <p class="text-xs text-muted-foreground">
              {t("projects.motionHint")}
            </p>
          </Show>
          <Show when={draft().replaceClipId}>
            <div class="flex flex-wrap items-center gap-2 text-xs text-primary">
              {t("projects.replaceStill")}
              <button
                class={small}
                onClick={() => edit({ replaceClipId: undefined })}
              >
                {t("projects.appendShot")}
              </button>
            </div>
          </Show>
        </Show>
        <label class="block space-y-1 text-sm">
          {t("projects.prompt")}
          <textarea
            rows={4}
            class={field}
            value={draft().prompt}
            onInput={(e) => edit({ prompt: e.currentTarget.value })}
          />
        </label>
        <Show when={draft().kind === "music"}>
          <label class="block space-y-1 text-sm">
            {t("projects.lyrics")}
            <textarea
              rows={4}
              class={field}
              value={draft().lyrics}
              onInput={(e) => edit({ lyrics: e.currentTarget.value })}
            />
          </label>
        </Show>
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label class="text-sm">
            {t("projects.seconds")}
            <Input
              type="number"
              min={draft().kind === "music" ? 1 : 4}
              max={draft().kind === "music" ? 360 : 15}
              value={draft().seconds}
              onInput={(e) => edit({ seconds: e.currentTarget.valueAsNumber })}
            />
          </label>
          <div class="flex items-end gap-1">
            <label class="min-w-0 flex-1 text-sm">
              {t("projects.seed")}
              <Input
                type="number"
                min={0}
                max={4294967295}
                value={draft().seed}
                onInput={(e) => edit({ seed: e.currentTarget.valueAsNumber })}
              />
            </label>
            <button
              aria-label={t("projects.seed")}
              class={small}
              onClick={() => edit({ seed: randomSeed() })}
            >
              <RefreshCw size={16} />
            </button>
          </div>
        </div>
        <Show
          when={
            props.project.timeline &&
            (props.project.kind !== "music" || draft().kind === "music")
          }
        >
          <label class="block text-sm">
            {t("timeline.destination")}
            <select
              class="mt-1 w-full rounded-lg border bg-background p-2"
              value={draft().episodeId ?? ""}
              onChange={(e) =>
                edit({
                  episodeId: e.currentTarget.value || undefined,
                  replaceClipId: undefined,
                })
              }
            >
              <option value="">{t("timeline.library")}</option>
              <For each={props.project.timeline?.episodes}>
                {(e) => (
                  <option value={e.id} selected={draft().episodeId === e.id}>
                    {e.title}
                  </option>
                )}
              </For>
            </select>
          </label>
        </Show>
        <p class="text-xs text-muted-foreground">{t("projects.useModel")}</p>
        <div class="flex flex-wrap gap-2">
          <button
            class={small}
            disabled={!validDraft(draft()) || busy()}
            onClick={() => submit(true)}
          >
            {t("projects.preflight")}
          </button>
          <Button
            disabled={!validDraft(draft()) || busy()}
            onClick={() => submit(false)}
          >
            {t(busy() ? "projects.running" : "projects.generate")}
          </Button>
        </div>
        <Show when={error()?.id === props.project.id}>
          <p
            role="alert"
            class="max-h-36 overflow-auto whitespace-pre-wrap break-words text-xs text-destructive"
          >
            {error()?.message}
          </p>
        </Show>
      </Show>
      <div class="max-h-72 space-y-2 overflow-auto" aria-live="polite">
        <For each={props.project.jobs?.filter((job) => !job.shots)}>
          {(job) => (
            <div class="space-y-1 border-t pt-2 text-sm">
              <div class="flex flex-wrap items-center gap-2">
                <strong>
                  {t(
                    job.kind === "music"
                      ? "projects.music"
                      : "projects.videoClip",
                  )}{" "}
                  · {t(`projects.${job.state}` as const)}
                </strong>
                <code class="text-xs text-muted-foreground" title={job.id}>
                  {job.id.slice(0, 8)}
                </code>
                <button
                  class="ml-auto text-xs text-primary"
                  onClick={() =>
                    edit({
                      prompt: job.prompt,
                      kind: job.kind,
                      seconds: job.seconds,
                      lyrics: job.lyrics,
                      seed: job.seed,
                      episodeId: job.episodeId,
                      images: job.images,
                      firstFrame: job.firstFrame,
                      lastFrame: job.lastFrame,
                      replaceClipId: undefined,
                    })
                  }
                >
                  {t("projects.reuse")}
                </button>
              </div>
              <p class="truncate text-xs text-muted-foreground">
                {job.outputs?.join(" · ") || job.prompt}
              </p>
              <Show when={job.error}>
                <p class="break-words text-xs text-destructive">{job.error}</p>
              </Show>
              <Show when={job.state === "waiting"}>
                <button
                  class={small}
                  onClick={() => creativeStore.pause(props.project.id, job)}
                >
                  {t("projects.pause")}
                </button>
              </Show>
              <Show when={job.state === "paused"}>
                <button
                  disabled={!enabled()}
                  class={small}
                  onClick={() => creativeStore.resume(props.project.id, job)}
                >
                  {t("projects.resume")}
                </button>
              </Show>
            </div>
          )}
        </For>
      </div>
    </section>
  );
}
