import { createMemo, createSignal, For, Show, onCleanup } from "solid-js";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { creativeStore } from "@/lib/store/creative-store";
import { isTauriRuntime, projectVoices, speakProjectLine } from "@/lib/tauri";
import { chapters, type Project } from "@/lib/creative";
import { activeEpisode, makeClip, schedule } from "@/lib/timeline";
import { clipFromFile } from "@/lib/timeline-player";
import { mixWave } from "@/lib/timeline-audio";
import {
  captionLines,
  missingDialogue,
  placeSeriesVoices,
  dialogue,
  placeVoices,
  type Casting,
  type Line,
  type SystemVoice,
  type Take,
} from "@/lib/dubbing";

const field = "min-w-0 rounded-lg border bg-background p-2 text-sm";
const small = field + " hover:bg-muted disabled:opacity-50";
export default function ProjectDubbing(props: { project: Project }) {
  const { t, locale } = useI18n();
  const p = () => props.project;
  const [voices, setVoices] = createSignal<SystemVoice[]>();
  const [source, setSource] = createSignal("auto");
  const [busy, setBusy] = createSignal(false);
  const [progress, setProgress] = createSignal("");
  const [error, setError] = createSignal("");
  const [notice, setNotice] = createSignal("");
  const [preview, setPreview] = createSignal("");
  const [merge, setMerge] = createSignal(!p().timeline);
  const [offset, setOffset] = createSignal(0);
  const episode = createMemo(() =>
    p().timeline ? activeEpisode(p().timeline!) : undefined,
  );
  const captions = createMemo(() => captionLines(episode()));
  const book = createMemo(() =>
    ["novel", "ebook"].includes(p().kind)
      ? chapters(p().drafts[3], p().name)
      : [],
  );
  const mode = () =>
    source() === "auto"
      ? captions().length
        ? "captions"
        : episode()?.script
          ? "script"
          : book().length
            ? "0"
            : "draft"
      : source();
  const script = () =>
    mode() === "script"
      ? (episode()?.script ?? "")
      : mode() === "draft"
        ? p().drafts[3]
        : mode() === "custom"
          ? (p().narration ?? "")
          : (book()[Number(mode())]?.content ?? "");
  const all = createMemo(() =>
    mode() === "series"
      ? missingDialogue(p())
      : mode() === "captions"
        ? captions()
        : dialogue(script()),
  );
  const [size, setSize] = createSignal(40);
  const first = () => (offset() < all().length ? offset() : 0);
  const lines = createMemo(() => all().slice(first(), first() + size()));
  const [continuous, setContinuous] = createSignal(false);
  const queue = () => (mode() === "series" && continuous() ? all() : lines());
  const roles = createMemo(() => [...new Set(queue().map((l) => l.role))]);
  const cast = (role: string): Casting =>
    p().cast?.find((v) => v.role === role) ?? {
      role,
      rate: 1,
      voice:
        voices()?.find((v) => v.language === locale())?.id ??
        voices()?.[0]?.id ??
        "",
    };
  const installed = (role: string) =>
    voices()?.some((v) => v.id === cast(role).voice);
  const change = (role: string, patch: Partial<Casting>) =>
    creativeStore.edit(p().id, {
      cast: [
        ...(p().cast ?? []).filter((c) => c.role !== role),
        { ...cast(role), ...patch },
      ],
    });
  let controller: AbortController | undefined;
  function clearPreview() {
    if (preview()) URL.revokeObjectURL(preview());
    setPreview("");
  }
  onCleanup(() => {
    controller?.abort();
    clearPreview();
  });
  async function load() {
    if (busy()) return;
    setBusy(true);
    setError("");
    try {
      const list = await projectVoices();
      setVoices(Array.isArray(list) ? list : []);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function run(sample?: Line) {
    if (busy()) return;
    const project = p();
    const target = episode()?.id;
    const series = mode() === "series";
    const chunkSize = size();
    const chain = series && continuous() && !sample;
    const list = (sample ? [sample] : queue()).map((line) => ({
      line,
      ...cast(line.role),
    }));
    const combine =
      merge() && !series && mode() !== "captions" && list.length > 1 && !sample;
    controller = new AbortController();
    const signal = controller.signal;
    setBusy(true);
    setError("");
    setNotice("");
    clearPreview();
    try {
      const takes: Take[] = [];
      const tag = crypto.randomUUID().slice(0, 6);
      let duration = 0;
      let saved = 0,
        placed = 0,
        overrun = false;
      async function commit() {
        signal.throwIfAborted();
        if (!takes.length) return;
        const latest = creativeStore
          .items()
          .find((item) => item.id === project.id);
        if (!latest) throw Error(t("projects.failed"));
        const result = series
          ? placeSeriesVoices(latest, takes)
          : placeVoices(latest, target, takes);
        const defaults = new Map(
          list.map(({ role, voice, rate }) => [role, { role, voice, rate }]),
        );
        for (const part of latest.cast ?? []) defaults.set(part.role, part);
        // 仅在末尾追加音频，原有素材索引不变。每批等待持久化完成再继续。
        const ok = await creativeStore.save({
          ...latest,
          cast: [...defaults.values()],
          files: result.files,
          timeline: result.timeline,
        });
        if (!ok) throw Error(t("projects.failed"));
        saved += takes.length;
        placed += result.placed;
        overrun ||= result.overrun;
        takes.length = 0;
        duration = 0;
        setNotice(
          [
            t("speech.saved"),
            String(saved),
            target ? t("speech.placed") + " " + placed : "",
            overrun ? t("speech.long") : "",
          ].join(" "),
        );
      }
      for (const [i, { line, voice, rate }] of list.entries()) {
        signal.throwIfAborted();
        setProgress(`${i + 1} / ${list.length}`);
        const data = await speakProjectLine(line.text, voice, rate);
        signal.throwIfAborted();
        const name = (line.role || t("speech.narrator")).replace(
          /[<>:"/\\|?*\u0000-\u001f]/g,
          "_",
        );
        const file = new File(
          [data],
          `${tag}-${String(i + 1).padStart(2, "0")}-${name}.wav`,
          { type: "audio/wav" },
        );
        const clip = await clipFromFile(file, i, signal);
        signal.throwIfAborted();
        if (sample) {
          setPreview(URL.createObjectURL(file));
          return;
        }
        if (chain && duration + clip.duration > 600) await commit();
        duration += clip.duration;
        if (duration > 600) throw Error(t("speech.limit"));
        takes.push({ file, line, seconds: clip.duration });
        if (chain && takes.length >= chunkSize) await commit();
      }
      if (combine) {
        const files = takes.map((v) => v.file);
        const seq = schedule(
          takes.map((v, i) => makeClip(i, v.file, v.seconds)),
          false,
        );
        const blob = await mixWave(files, seq, signal, () => {});
        const file = new File([blob], tag + ".wav", { type: "audio/wav" });
        const clip = await clipFromFile(file, 0, signal);
        takes.splice(0, takes.length, {
          file,
          seconds: clip.duration,
          line: takes[0].line,
        });
      }
      await commit();
    } catch (e) {
      if (!signal.aborted) setError(String(e));
    } finally {
      setBusy(false);
      setProgress("");
      controller = undefined;
    }
  }
  return (
    <Show when={isTauriRuntime()}>
      <details
        class="space-y-3 rounded-xl border bg-background/70 p-4 text-sm"
        onToggle={(e) => {
          if (e.currentTarget.open && !voices()) void load();
        }}
      >
        <summary class="cursor-pointer font-semibold">
          {t("speech.title")}
        </summary>
        <p class="text-xs text-muted-foreground">{t("speech.help")}</p>
        <Show
          when={voices()?.length}
          fallback={
            <Show when={!busy()}>
              <p>{t("speech.unavailable")}</p>
              <button class={small} onClick={load}>
                {t("speech.refresh")}
              </button>
            </Show>
          }
        >
          <fieldset disabled={busy()} class="min-w-0 space-y-3">
            <select
              class={field + " w-full"}
              aria-label={t("speech.source")}
              value={mode()}
              onChange={(e) => {
                setSource(e.currentTarget.value);
                setOffset(0);
                clearPreview();
                setNotice("");
              }}
            >
              <Show when={episode()}>
                <Show when={p().kind === "series" || p().kind === "film"}>
                  <option value="series" selected={mode() === "series"}>
                    {t("speech.series")}
                  </option>
                </Show>
                <option value="captions" selected={mode() === "captions"}>
                  {t("speech.captions")}
                </option>
                <option value="script" selected={mode() === "script"}>
                  {t("speech.script")}
                </option>
              </Show>
              <For each={book()}>
                {(c, i) => (
                  <option value={i()} selected={mode() === String(i())}>
                    {c.title}
                  </option>
                )}
              </For>
              <option value="draft" selected={mode() === "draft"}>
                {t("speech.draft")}
              </option>
              <option value="custom" selected={mode() === "custom"}>
                {t("speech.custom")}
              </option>
            </select>
            <Show when={mode() === "series"}>
              <p class="text-xs text-muted-foreground">
                {t("speech.seriesHelp")} · {all().length}
              </p>
            </Show>
            <Show when={mode() === "custom"}>
              <textarea
                class={field + " w-full"}
                rows={5}
                aria-label={t("speech.custom")}
                value={p().narration ?? ""}
                onInput={(e) => {
                  setOffset(0);
                  creativeStore.edit(p().id, {
                    narration: e.currentTarget.value,
                  });
                }}
              />
            </Show>
            <Show when={lines().length} fallback={<p>{t("speech.empty")}</p>}>
              <div class="max-h-40 space-y-1 overflow-auto rounded-lg bg-muted/50 p-3">
                <For each={lines()}>
                  {(line, i) => (
                    <p class="break-words">
                      <b>
                        <Show when={mode() === "series"}>
                          {
                            p().timeline?.episodes.find(
                              (ep) => ep.id === line.episodeId,
                            )?.title
                          }{" "}
                          ·{" "}
                        </Show>
                        {first() + i() + 1} ·{" "}
                        {line.role || t("speech.narrator")}
                      </b>
                      　{line.text}
                    </p>
                  )}
                </For>
              </div>
              <Show when={all().length > 1}>
                <label>
                  {t("speech.batch")}{" "}
                  <select
                    class={field}
                    value={size()}
                    onChange={(e) => {
                      setOffset(0);
                      setSize(Number(e.currentTarget.value));
                    }}
                  >
                    <For each={[1, 5, 10, 20, 40]}>
                      {(n) => (
                        <option selected={size() === n} value={n}>
                          {n}
                        </option>
                      )}
                    </For>
                  </select>
                </label>
              </Show>
              <Show when={mode() !== "series" && all().length > size()}>
                <div class="flex items-center gap-2">
                  <button
                    class={small}
                    disabled={!first()}
                    onClick={() => setOffset(first() - size())}
                  >
                    {t("speech.prev")}
                  </button>
                  {first() + 1}–{first() + lines().length} / {all().length}
                  <button
                    class={small}
                    disabled={first() + size() >= all().length}
                    onClick={() => setOffset(first() + size())}
                  >
                    {t("speech.next")}
                  </button>
                </div>
              </Show>
              <Show when={mode() === "series" && all().length > size()}>
                <label class="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={continuous()}
                    onChange={(e) => setContinuous(e.currentTarget.checked)}
                  />
                  {t("speech.continueAll")}
                </label>
              </Show>
              <For each={roles()}>
                {(role) => (
                  <div class="flex flex-wrap items-center gap-2">
                    <strong class="break-all">
                      {role || t("speech.narrator")}
                    </strong>
                    <select
                      class={field + " flex-1 basis-40"}
                      aria-label={
                        t("speech.voice") + " " + (role || t("speech.narrator"))
                      }
                      value={cast(role).voice}
                      onChange={(e) =>
                        change(role, { voice: e.currentTarget.value })
                      }
                    >
                      <Show when={!installed(role)}>
                        <option selected disabled>
                          {t("speech.unavailable")}
                        </option>
                      </Show>
                      <For each={voices()}>
                        {(v) => (
                          <option
                            value={v.id}
                            selected={v.id === cast(role).voice}
                          >
                            {v.name} · {v.language}
                          </option>
                        )}
                      </For>
                    </select>
                    <label>
                      {t("speech.speed")}{" "}
                      <select
                        class={field}
                        value={cast(role).rate}
                        onChange={(e) =>
                          change(role, { rate: Number(e.currentTarget.value) })
                        }
                      >
                        <For each={[0.5, 0.75, 1, 1.1, 1.25, 1.5, 1.75, 2]}>
                          {(r) => (
                            <option value={r} selected={cast(role).rate === r}>
                              {r}×
                            </option>
                          )}
                        </For>
                      </select>
                    </label>
                    <button
                      class={small}
                      disabled={!installed(role)}
                      onClick={() => run(queue().find((l) => l.role === role))}
                    >
                      {t("speech.listen")}
                    </button>
                  </div>
                )}
              </For>
              <Show when={preview()}>
                <audio controls class="w-full" src={preview()} />
              </Show>
              <Show
                when={
                  mode() !== "series" &&
                  mode() !== "captions" &&
                  lines().length > 1
                }
              >
                <label class="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={merge()}
                    onChange={(e) => setMerge(e.currentTarget.checked)}
                  />
                  {t("speech.merge")}
                </label>
              </Show>
              <Button
                disabled={busy() || roles().some((r) => !installed(r))}
                onClick={() => run()}
              >
                {t(
                  mode() === "series"
                    ? continuous() && all().length > size()
                      ? "speech.fillAll"
                      : "speech.fill"
                    : episode()
                      ? "speech.append"
                      : "speech.create",
                )}
              </Button>
            </Show>
          </fieldset>
        </Show>
        <Show when={busy()}>
          <button
            class={small}
            onClick={() => controller?.abort()}
            disabled={!progress()}
          >
            {t("speech.stop")} {progress()}
          </button>
        </Show>
        <Show when={notice()}>
          <p role="status">{notice()}</p>
        </Show>
        <Show when={error()}>
          <p role="alert" class="break-words text-destructive">
            {error()}
          </p>
        </Show>
      </details>
    </Show>
  );
}
