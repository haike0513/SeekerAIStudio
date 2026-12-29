import { createMemo, createEffect, createSignal, For, Show } from "solid-js";
import VideoReferences from "./VideoReferences";
import { imageReferences } from "@/lib/reference-assets";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { creativeStore } from "@/lib/store/creative-store";
import { toolStore } from "@/lib/tools";
import { isTauriRuntime } from "@/lib/tauri";
import type { Project } from "@/lib/creative";
import { shotRows, editShot, missingShots, type ShotRow } from "@/lib/motion";
import { validDraft, type Shot } from "@/lib/media-jobs";

const field = "min-w-0 rounded-lg border bg-background p-2 text-sm";
const small = field + " hover:bg-muted disabled:opacity-50";
export default function MotionBatch(props: { project: Project }) {
  const { t } = useI18n();
  const p = () => props.project;
  const [all, setAll] = createSignal(false);
  const [open, setOpen] = createSignal(false);
  const [selected, setSelected] = createSignal<string[]>([]);
  const [error, setError] = createSignal("");
  const [references, setReferences] = createSignal(false);
  const rows = createMemo(() => {
    if (!open()) return [];
    const list = shotRows(p(), all());
    return references()
      ? list.map((row) => ({
          ...row,
          shot: {
            ...row.shot,
            lastFrame: undefined,
            images: imageReferences(p(), row.shot),
          },
        }))
      : list;
  });
  const byKey = createMemo(() => new Map(rows().map((row) => [row.key, row])));
  const chosen = createMemo(() =>
    rows().filter((row) => !row.pending && selected().includes(row.key)),
  );
  const busy = () => creativeStore.submitting().includes(p().id);
  const enabled = () => isTauriRuntime() && toolStore.state.comfyui.enabled;
  const ready = () =>
    enabled() &&
    !busy() &&
    chosen().length > 0 &&
    chosen().length <= 8 &&
    chosen().every((row) => validDraft(row.shot));
  function edit(row: ShotRow, patch: Partial<ShotRow["motion"]>) {
    creativeStore.edit(p().id, { timeline: editShot(p(), row, patch) });
  }
  async function submit(
    dry: boolean,
    shots: Shot[] = chosen().map((r) => r.shot),
  ) {
    if (!shots.length || busy()) return;
    setError("");
    try {
      await creativeStore.submit(p().id, shots[0], dry, shots);
      if (!dry) setSelected([]);
    } catch (e) {
      setError(String(e));
    }
  }
  return (
    <details
      class="space-y-3 rounded-xl border bg-background/70 p-4 text-sm"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary class="cursor-pointer font-semibold">
        {t("motion.title")}
      </summary>
      <Show when={open()}>
        <label class="flex items-center gap-2">
          <input
            type="checkbox"
            checked={references()}
            onChange={(e) => setReferences(e.currentTarget.checked)}
          />
          {t("resources.mode")}
        </label>
        <p class="text-xs text-muted-foreground">
          {t(references() ? "resources.batch" : "motion.help")}
        </p>
        <div class="flex flex-wrap items-center gap-2">
          <Show when={(p().timeline?.episodes.length ?? 0) > 1}>
            <label class="flex items-center gap-2">
              <input
                type="checkbox"
                checked={all()}
                onChange={(e) => {
                  setSelected([]);
                  setAll(e.currentTarget.checked);
                }}
              />
              {t("motion.all")}
            </label>
          </Show>
          <button
            class={small}
            onClick={() =>
              setSelected(
                rows()
                  .filter((r) => !r.pending)
                  .slice(0, 8)
                  .map((r) => r.key),
              )
            }
          >
            {t("motion.select")}
          </button>
          <button class={small} onClick={() => setSelected([])}>
            {t("motion.clear")}
          </button>
          <span>{chosen().length} / 8</span>
        </div>
        <div class="max-h-[32rem] space-y-2 overflow-auto">
          <For
            each={rows().map((r) => r.key)}
            fallback={<p class="text-muted-foreground">{t("motion.empty")}</p>}
          >
            {(key) => {
              const row = () => byKey().get(key)!;
              const [preview, setPreview] = createSignal("");
              createEffect(
                () => p().files[row()?.shot.firstFrame ?? -1],
                (file) => {
                  if (!file) return;
                  const url = URL.createObjectURL(file);
                  setPreview(url);
                  return () => URL.revokeObjectURL(url);
                },
              );
              return (
                <Show when={row()}>
                  <fieldset
                    disabled={row().pending || busy()}
                    class="min-w-0 space-y-2 rounded-lg border p-3 disabled:opacity-60"
                  >
                    <label class="flex items-center gap-2 break-all">
                      <input
                        type="checkbox"
                        checked={!row().pending && selected().includes(key)}
                        disabled={
                          !selected().includes(key) && chosen().length >= 8
                        }
                        onChange={(e) =>
                          setSelected(
                            e.currentTarget.checked
                              ? [...selected(), key]
                              : selected().filter((k) => k !== key),
                          )
                        }
                      />
                      <span>
                        {row().shot.label} ·{" "}
                        {p().files[row().shot.firstFrame]?.name}
                      </span>
                      <Show when={row().pending}>{t("motion.pending")}</Show>
                    </label>
                    <div class="flex flex-wrap items-start gap-2">
                      <img
                        class="aspect-[9/5] w-28 rounded-md object-cover"
                        alt=""
                        src={preview()}
                      />
                      <textarea
                        class={field + " flex-1 basis-48"}
                        rows={3}
                        aria-label={
                          t("motion.description") + " " + row().shot.label
                        }
                        value={row().motion.prompt}
                        onInput={(e) =>
                          edit(row(), { prompt: e.currentTarget.value })
                        }
                      />
                    </div>
                    <div class="flex flex-wrap items-center gap-3">
                      <label>
                        {t("projects.seconds")}{" "}
                        <input
                          class={field + " w-16"}
                          type="number"
                          min={4}
                          max={15}
                          value={row().motion.seconds}
                          onInput={(e) =>
                            edit(row(), {
                              seconds: e.currentTarget.valueAsNumber,
                            })
                          }
                        />
                      </label>
                      <label>
                        {t("projects.seed")}{" "}
                        <input
                          class={field + " w-36"}
                          type="number"
                          min={0}
                          max={4294967295}
                          value={row().motion.seed}
                          onInput={(e) =>
                            edit(row(), { seed: e.currentTarget.valueAsNumber })
                          }
                        />
                      </label>
                      <Show when={!references() && row().next !== undefined}>
                        <label class="flex items-center gap-1">
                          <input
                            type="checkbox"
                            checked={row().motion.link}
                            onChange={(e) =>
                              edit(row(), { link: e.currentTarget.checked })
                            }
                          />
                          {t("motion.link")}
                        </label>
                      </Show>
                    </div>
                    <Show when={references()}>
                      <VideoReferences
                        files={p().files}
                        images={row().shot.images ?? []}
                      />
                    </Show>
                  </fieldset>
                </Show>
              );
            }}
          </For>
        </div>
        <Show when={!enabled()}>
          <p>{t("projects.enableComfy")}</p>
        </Show>
        <div class="flex flex-wrap gap-2">
          <button
            class={small}
            disabled={!ready()}
            onClick={() => submit(true)}
          >
            {t("projects.preflight")}
          </button>
          <Button disabled={!ready()} onClick={() => submit(false)}>
            {t("motion.run")}
          </Button>
        </div>
        <Show when={error()}>
          <p role="alert" class="break-words text-destructive">
            {error()}
          </p>
        </Show>
        <For each={p().jobs?.filter((job) => job.shots)}>
          {(job) => {
            const missing = createMemo(() => missingShots(p(), job));
            return (
              <div class="space-y-2 border-t pt-2">
                <div class="flex flex-wrap items-center gap-2">
                  <b>
                    {t(`projects.${job.state}` as const)} · {job.id.slice(0, 8)}
                  </b>
                  <Show when={job.state === "waiting"}>
                    <button
                      class={small}
                      onClick={() => creativeStore.pause(p().id, job)}
                    >
                      {t("projects.pause")}
                    </button>
                  </Show>
                  <Show when={job.state === "paused"}>
                    <button
                      class={small}
                      disabled={!enabled()}
                      onClick={() => creativeStore.resume(p().id, job)}
                    >
                      {t("projects.resume")}
                    </button>
                  </Show>
                  <Show when={missing().length}>
                    <button
                      class={small}
                      disabled={!enabled() || busy()}
                      onClick={() => submit(false, missing())}
                    >
                      {t("motion.retry")} ({missing().length})
                    </button>
                  </Show>
                </div>
                <For each={job.shots}>
                  {(shot, i) => (
                    <p class="break-all text-xs">
                      {shot.label} ·{" "}
                      {job.placed?.includes(i())
                        ? t("motion.placed")
                        : job.received?.includes(i())
                          ? t("timeline.library")
                          : job.state === "done" || job.state === "error"
                            ? t("motion.missing")
                            : t(`projects.${job.state}` as const)}{" "}
                      {job.outputs?.[job.received?.indexOf(i()) ?? -1]}
                    </p>
                  )}
                </For>
                <Show when={job.error}>
                  <p class="break-words text-destructive">{job.error}</p>
                </Show>
              </div>
            );
          }}
        </For>
      </Show>
    </details>
  );
}
