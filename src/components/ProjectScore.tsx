import { createMemo, createSignal, For, Show, onCleanup } from "solid-js";
import { useI18n } from "@/lib/i18n";
import { creativeStore } from "@/lib/store/creative-store";
import { Button } from "@/components/ui/button";
import type { Project } from "@/lib/creative";
import { arrangeScore, scoreEpisodes } from "@/lib/soundtrack";
import { clipFromFile } from "@/lib/timeline-player";
import { schedule } from "@/lib/timeline";

const field = "w-full min-w-0 rounded-md border bg-background p-2 text-sm";
export default function ProjectScore(props: { project: Project }) {
  const { t } = useI18n();
  const p = () => props.project;
  const [open, setOpen] = createSignal(false);
  const [all, setAll] = createSignal(false);
  const [volume, setVolume] = createSignal(30);
  const [duck, setDuck] = createSignal(70);
  const [fade, setFade] = createSignal(1);
  const [chosen, setChosen] = createSignal<File>();
  const [message, setMessage] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const controller = new AbortController();
  onCleanup(() => controller.abort());
  const files = createMemo(() => {
    if (!open()) return [];
    const list = [
      p(),
      ...creativeStore
        .items()
        .filter((v) => v.kind === "music" && v.id !== p().id),
    ];
    const found = new Set<File>();
    return list.flatMap((v) =>
      v.files.flatMap((file) => {
        if (!file.type.startsWith("audio/") || found.has(file)) return [];
        found.add(file);
        return [{ file, label: v.name + " · " + file.name }];
      }),
    );
  });
  const episodes = () => scoreEpisodes(p().timeline!, all());
  const valid = () => files().some((a) => a.file === chosen());
  const replacing = () => episodes().some((e) => e.clips.some((c) => c.score));
  const total = () =>
    episodes().reduce((n, e) => n + schedule(e.clips, true).duration, 0);
  async function apply() {
    const project = p(),
      file = chosen();
    if (!file || !valid() || busy() || !episodes().length) return;
    const ids = episodes().map((e) => e.id);
    const settings = {
      volume: volume() / 100,
      duck: duck() / 100,
      fade: fade(),
    };
    setBusy(true);
    setMessage("");
    try {
      const clip = await clipFromFile(file, 0, controller.signal);
      if (controller.signal.aborted) return;
      const latest = creativeStore.items().find((v) => v.id === project.id);
      if (!latest || latest.timeline !== project.timeline || !valid()) {
        setMessage(t("score.changed"));
        return;
      }
      const result = arrangeScore(latest, file, clip.duration, ids, settings);
      creativeStore.edit(project.id, result);
      setMessage(t("score.saved") + " · " + ids.length);
    } catch (e) {
      if (!controller.signal.aborted)
        setMessage(
          e instanceof Error && e.message === "loops"
            ? t("score.loops")
            : t("timeline.probeFailed"),
        );
    } finally {
      setBusy(false);
    }
  }
  function clear() {
    const ids = episodes().map((e) => e.id);
    const timeline = p().timeline!;
    creativeStore.edit(p().id, {
      timeline: {
        ...timeline,
        episodes: timeline.episodes.map((e) =>
          ids.includes(e.id)
            ? { ...e, clips: e.clips.filter((c) => !c.score) }
            : e,
        ),
      },
    });
    setMessage(t("score.cleared"));
  }
  return (
    <details
      class="rounded-xl border bg-background/70 p-3 text-sm"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary class="cursor-pointer font-medium">{t("score.title")}</summary>
      <Show when={open()}>
        <fieldset class="mt-3 min-w-0 space-y-3" disabled={busy()}>
          <p class="text-xs leading-5 text-muted-foreground">
            {t("score.help")}
          </p>
          <Show when={p().timeline!.episodes.length > 1}>
            <label class="flex items-center gap-2">
              <input
                type="checkbox"
                checked={all()}
                onChange={(e) => {
                  setAll(e.currentTarget.checked);
                  setMessage("");
                }}
              />
              {t("score.all")}
            </label>
          </Show>
          <p class="text-xs tabular-nums">
            {t("score.scope")} · {episodes().length} · {total().toFixed(1)}{" "}
            {t("timeline.seconds")}
          </p>
          <Show when={files().length} fallback={<p>{t("score.empty")}</p>}>
            <select
              class={field}
              aria-label={t("score.track")}
              onChange={(e) => {
                setChosen(files()[e.currentTarget.selectedIndex - 1]?.file);
                setMessage("");
              }}
            >
              <option selected={!valid()} value="">
                {t("score.track")}
              </option>
              <For each={files()}>
                {(a, i) => (
                  <option value={i()} selected={a.file === chosen()}>
                    {a.label}
                  </option>
                )}
              </For>
            </select>
            <div class="grid gap-3 sm:grid-cols-3">
              <label class="text-xs">
                {t("timeline.volume")} · {volume()}
                <input
                  type="range"
                  class="w-full"
                  min="0"
                  max="100"
                  aria-label={t("timeline.volume")}
                  value={volume()}
                  onInput={(e) => setVolume(e.currentTarget.valueAsNumber)}
                />
              </label>
              <label class="text-xs">
                {t("score.duck")} · {duck()}%
                <input
                  type="range"
                  class="w-full"
                  min="0"
                  max="100"
                  aria-label={t("score.duck")}
                  value={duck()}
                  onInput={(e) => setDuck(e.currentTarget.valueAsNumber)}
                />
              </label>
              <label class="text-xs">
                {t("score.fade")} · {fade()} {t("timeline.seconds")}
                <input
                  type="range"
                  class="w-full"
                  min="0"
                  max="10"
                  step="0.25"
                  aria-label={t("score.fade")}
                  value={fade()}
                  onInput={(e) => setFade(e.currentTarget.valueAsNumber)}
                />
              </label>
            </div>
          </Show>
          <div class="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              disabled={!valid() || !episodes().length}
              onClick={apply}
            >
              {t(replacing() ? "score.replace" : "score.apply")}
            </Button>
            <Show when={replacing()}>
              <Button size="sm" variant="outline" onClick={clear}>
                {t("score.clear")}
              </Button>
            </Show>
            <span role="status" class="text-xs">
              {message()}
            </span>
          </div>
        </fieldset>
      </Show>
    </details>
  );
}
