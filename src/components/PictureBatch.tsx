import { createMemo, createSignal, For, Show } from "solid-js";
import VideoReferences from "./VideoReferences";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { isTauriRuntime } from "@/lib/tauri";
import { toolStore } from "@/lib/tools";
import { creativeStore } from "@/lib/store/creative-store";
import type { Project } from "@/lib/creative";
import {
  pictureReferences,
  pictureRow,
  planPictures,
  validPictures,
  type PictureRow,
  type PicturePlan,
  type PictureJob,
} from "@/lib/picture-plan";

const controls = "flex flex-wrap items-center gap-2";
const field = "rounded-md border bg-background p-2 text-sm";
const dimensions = [
  [1024, 1024],
  [1152, 640],
  [640, 1152],
  [1024, 768],
  [768, 1024],
  [512, 512],
];
export default function PictureBatch(props: { project: Project }) {
  const { t } = useI18n();
  const [open, setOpen] = createSignal(false);
  const [error, setError] = createSignal("");
  const [pageOffset, setOffset] = createSignal(0);
  const offset = () =>
    pageOffset() < (p().picturePlan?.rows.length ?? 0) ? pageOffset() : 0;
  const p = () => props.project;
  const plan = () => p().picturePlan!;
  const rows = () => plan().rows;
  const withRefs = () => rows().some((r) => r.images !== undefined);
  function setReferences(enabled: boolean) {
    update({
      rows: rows().map((row) => ({
        ...row,
        images: enabled ? pictureReferences(p(), row.target) : undefined,
      })),
    });
  }
  const busy = () => creativeStore.submitting().includes(p().id);
  const enabled = () => isTauriRuntime() && toolStore.state.comfyui.enabled;
  const count = createMemo(
    () => p().picturePlan?.rows.filter((r) => r.enabled).length ?? 0,
  );
  const active = () =>
    p().pictureJobs?.filter(
      (j) => j.state === "waiting" || j.state === "paused",
    ).length ?? 0;
  const edit = (next: PicturePlan) => {
    setError("");
    creativeStore.edit(p().id, { picturePlan: next });
  };
  function update(change: Partial<PicturePlan>) {
    edit({ ...plan(), ...change });
  }
  function patch(index: number, change: Partial<PictureRow>) {
    update({
      rows: rows().map((row, i) => (i === index ? { ...row, ...change } : row)),
    });
  }
  function replace(next: PicturePlan) {
    if (p().picturePlan?.rows.length && !confirm(t("pictures.confirm"))) return;
    edit(next);
    setOffset(0);
  }
  function add() {
    const next = rows().slice();
    const row = pictureRow("", String(next.length + 1));
    if (withRefs()) row.images = pictureReferences(p(), row.target);
    next.push(row);
    update({ rows: next });
    setOffset(Math.floor((next.length - 1) / 12) * 12);
  }
  function reuse(job: PictureJob, missing: boolean) {
    replace({
      height: job.height,
      width: job.width,
      assign: job.assign,
      rows: job.rows
        .filter((_, i) => !missing || !job.results?.[i])
        .map((r) => ({ ...r, enabled: true })),
    });
  }
  async function submit(dry: boolean) {
    setError("");
    try {
      await creativeStore.submitPictures(p().id, plan(), dry);
    } catch (e) {
      setError(String(e));
    }
  }
  return (
    <details
      id="project-picture-batch"
      class="rounded-xl border bg-muted/15 p-3 text-sm"
      onToggle={(e) => {
        setOpen(e.currentTarget.open);
        if (e.currentTarget.open) setOffset(0);
      }}
    >
      <summary class="cursor-pointer font-semibold">
        {t("pictures.title")}
        <Show when={active()}>
          {" "}
          · {active()} {t("pictures.active")}
        </Show>
      </summary>
      <Show when={open()}>
        <div class="mt-3 space-y-3">
          <p class="text-xs leading-5 text-muted-foreground">
            {t("pictures.help")}
          </p>
          <div class={controls}>
            <Button
              size="sm"
              variant="outline"
              disabled={busy()}
              onClick={() => replace(planPictures(p()))}
            >
              {t("pictures.build")}
            </Button>
            <Show when={p().picturePlan}>
              <Button size="sm" variant="outline" onClick={add}>
                {t("pictures.add")}
              </Button>
              <select
                class={field}
                aria-label={t("pictures.dimensions")}
                value={plan().width + "x" + plan().height}
                onChange={(e) => {
                  const [width, height] =
                    dimensions[e.currentTarget.selectedIndex];
                  update({ width, height });
                }}
              >
                <For each={dimensions}>
                  {([w, h]) => (
                    <option
                      value={w + "x" + h}
                      selected={plan().width === w && plan().height === h}
                    >
                      {w} × {h}
                    </option>
                  )}
                </For>
              </select>
            </Show>
          </div>
          <Show when={p().picturePlan}>
            <Show when={!rows().length}>
              <p>{t("pictures.empty")}</p>
            </Show>
            <Show when={rows().length}>
              <div class="space-y-2 rounded-lg bg-muted/50 p-3 text-sm">
                <label class="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={withRefs()}
                    onChange={(e) => setReferences(e.currentTarget.checked)}
                  />
                  {t("pictures.useRefs")}
                </label>
                <Show when={withRefs()}>
                  <p class="text-xs leading-5 text-muted-foreground">
                    {t("pictures.refHelp")}
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setReferences(true)}
                  >
                    {t("pictures.refreshRefs")}
                  </Button>
                </Show>
              </div>
              <div class={controls}>
                <button
                  class="text-xs text-primary"
                  onClick={() =>
                    update({
                      rows: rows().map((r, i) => ({
                        ...r,
                        enabled: i >= offset() && i < offset() + 12,
                      })),
                    })
                  }
                >
                  {t("pictures.page")}
                </button>
                <button
                  class="text-xs text-primary"
                  onClick={() =>
                    update({
                      rows: rows().map((r) => ({ ...r, enabled: false })),
                    })
                  }
                >
                  {t("pictures.none")}
                </button>
                <button
                  class="text-xs text-primary"
                  onClick={() =>
                    update({
                      rows: rows().map((r) => ({ ...r, seed: rows()[0].seed })),
                    })
                  }
                >
                  {t("pictures.seed")}
                </button>
                <span class="ml-auto text-xs">
                  {t("pictures.selected")} {count()} / {rows().length}
                </span>
              </div>
              <div class="max-h-[28rem] space-y-2 overflow-auto pr-1">
                <For
                  each={rows()
                    .slice(offset(), offset() + 12)
                    .map((_, i) => i + offset())}
                >
                  {(i) => {
                    const row = () => rows()[i];
                    return (
                      <div class="space-y-2 rounded-lg border bg-background p-2">
                        <div class={controls}>
                          <label class="flex min-w-0 basis-full items-center gap-2 sm:flex-1">
                            <input
                              type="checkbox"
                              checked={row().enabled}
                              onChange={(e) =>
                                patch(i, { enabled: e.currentTarget.checked })
                              }
                            />
                            <span
                              class="line-clamp-2 break-words"
                              title={row().label}
                            >
                              {i + 1} ·{" "}
                              {t(`pictures.${row().target.kind}` as const)} ·{" "}
                              {row().label}
                            </span>
                          </label>
                          <label class="flex items-center gap-1 text-xs">
                            {t("projects.seed")}
                            <input
                              type="number"
                              min="0"
                              max="4294967295"
                              class={field + " w-32 py-1"}
                              value={row().seed}
                              aria-label={t("projects.seed") + " " + (i + 1)}
                              onChange={(e) => {
                                const seed = e.currentTarget.valueAsNumber;
                                if (
                                  !Number.isInteger(seed) ||
                                  seed < 0 ||
                                  seed > 0xffffffff
                                ) {
                                  e.currentTarget.value = String(row().seed);
                                  setError(t("pictures.invalid"));
                                  return;
                                }
                                patch(i, { seed });
                              }}
                            />
                          </label>
                        </div>
                        <Show when={row().images}>
                          <VideoReferences
                            files={p().files}
                            images={row().images ?? []}
                            onRemove={(n) =>
                              patch(i, {
                                images: row().images?.filter((_, j) => j !== n),
                              })
                            }
                          />
                        </Show>
                        <textarea
                          class={field + " block w-full"}
                          rows={2}
                          value={row().prompt}
                          placeholder={t("pictures.prompt")}
                          aria-label={t("pictures.prompt") + " " + (i + 1)}
                          onInput={(e) =>
                            patch(i, { prompt: e.currentTarget.value })
                          }
                        />
                      </div>
                    );
                  }}
                </For>
              </div>
              <Show when={rows().length > 12}>
                <div class={controls}>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!offset()}
                    onClick={() => setOffset(offset() - 12)}
                  >
                    {t("pictures.previous")}
                  </Button>
                  {offset() + 1} – {Math.min(rows().length, offset() + 12)}
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={offset() + 12 >= rows().length}
                    onClick={() => setOffset(offset() + 12)}
                  >
                    {t("pictures.next")}
                  </Button>
                </div>
              </Show>
              <label class="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={plan().assign}
                  onChange={(e) => update({ assign: e.currentTarget.checked })}
                />
                {t("pictures.assign")}
              </label>
              <p class="text-xs leading-5 text-muted-foreground">
                {t("pictures.destinations")}
              </p>
              <Show when={!validPictures(plan())}>
                <p role="alert" class="text-destructive">
                  {withRefs()
                    ? t("pictures.invalidRefs")
                    : t("pictures.invalid")}
                </p>
              </Show>
              <Show
                when={enabled()}
                fallback={
                  <p class="text-muted-foreground">
                    {t("projects.enableComfy")}
                  </p>
                }
              >
                <div class={controls}>
                  <Button
                    disabled={!validPictures(plan()) || busy()}
                    variant="outline"
                    onClick={() => void submit(true)}
                  >
                    {t("pictures.validate")}
                  </Button>
                  <Button
                    disabled={
                      !validPictures(plan()) ||
                      busy() ||
                      p().pictureJobs?.some((j) => j.state === "waiting")
                    }
                    onClick={() => void submit(false)}
                  >
                    {t("pictures.generate")} · {count()}
                  </Button>
                  <Show when={busy()}>{t("projects.running")}</Show>
                </div>
              </Show>
            </Show>
          </Show>
          <Show when={error()}>
            <p role="alert" class="break-all text-xs text-destructive">
              {error()}
            </p>
          </Show>
          <For each={p().pictureJobs}>
            {(job) => (
              <div class="space-y-2 border-t pt-3">
                <div class={controls}>
                  <strong>
                    {t(`projects.${job.state}` as const)} ·{" "}
                    {job.results?.filter(Boolean).length ?? 0} /{" "}
                    {job.rows.length}
                  </strong>
                  <code class="text-xs">{job.id.slice(0, 12)}</code>
                  <Show when={job.state === "waiting"}>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => creativeStore.pausePictures(p().id, job)}
                    >
                      {t("projects.pause")}
                    </Button>
                  </Show>
                  <Show when={job.state === "paused"}>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!enabled()}
                      onClick={() => creativeStore.resumePictures(p().id, job)}
                    >
                      {t("projects.resume")}
                    </Button>
                  </Show>
                  <Show when={job.state === "error"}>
                    <Button size="sm" onClick={() => reuse(job, true)}>
                      {t("pictures.retry")}
                    </Button>
                  </Show>
                  <button
                    class="text-xs text-primary"
                    onClick={() => reuse(job, false)}
                  >
                    {t("projects.reuse")}
                  </button>
                </div>
                <Show when={job.error}>
                  <p class="break-all text-xs text-destructive">{job.error}</p>
                </Show>
                <For each={job.results}>
                  {(result, i) => (
                    <p class="break-words text-xs">
                      {job.rows[i()].label} ·{" "}
                      {result
                        ? result.filename +
                          " · " +
                          t(
                            result.assigned
                              ? "pictures.assigned"
                              : "pictures.library",
                          )
                        : t("projects.error")}
                    </p>
                  )}
                </For>
              </div>
            )}
          </For>
        </div>
      </Show>
    </details>
  );
}
