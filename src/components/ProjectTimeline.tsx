import ProjectScore from "./ProjectScore";
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  onCleanup,
  Show,
} from "solid-js";
import { Clapperboard, Play, Plus, Scissors, Square } from "@lucide/solid";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import ClipInspector from "./ClipInspector";
import TimelineTracks from "./TimelineTracks";
import {
  mixWave,
  renderStems,
  extractOriginal,
  originalClip,
} from "@/lib/timeline-audio";
import { useI18n } from "@/lib/i18n";
import { toastStore } from "@/lib/toast";
import { chapters, type Project } from "@/lib/creative";
import { creativeStore } from "@/lib/store/creative-store";
import { shotRows } from "@/lib/motion";
import { draftFor } from "@/lib/media-jobs";
import { visualPrompt } from "@/lib/creative";
import { download } from "@/lib/project-export";
import {
  activeEpisode,
  changeEpisode,
  episode,
  schedule,
  subtitles,
  timecode,
  splitClip,
  canSplit,
  type Clip,
  type Episode,
  type Timeline,
} from "@/lib/timeline";
import {
  clipFromFile,
  playSequence,
  sequenceForFiles,
  scrub,
} from "@/lib/timeline-player";

const action =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border bg-background px-3 py-2 text-sm hover:bg-muted disabled:opacity-50";
const select = "min-w-0 flex-1 rounded-lg border bg-background p-2 text-sm";
const format = (seconds: number) =>
  timecode(seconds).replace(",", ".").replace(/^00:/, "");
type Mode = "preview" | "export" | "season" | "adding";

export default function ProjectTimeline(props: { project: Project }) {
  const { t } = useI18n();
  const p = () => props.project;
  const video = () => p().kind !== "music";
  const series = () => p().kind === "series";
  const timeline = () => p().timeline!;
  const current = () => activeEpisode(timeline());
  const [selected, setSelected] = createSignal("");
  const [asset, setAsset] = createSignal<File>();
  const [cursor, setCursor] = createSignal(0);
  const [mode, setMode] = createSignal<Mode>();
  const [progress, setProgress] = createSignal(0);
  let canvas!: HTMLCanvasElement;
  let script!: HTMLTextAreaElement;
  let controller: AbortController | undefined;
  onCleanup(() => controller?.abort());
  const available = createMemo(() =>
    p().files.filter((f) => video() || f.type.startsWith("audio/")),
  );
  const source = () => available().find((f) => f === asset()) ?? available()[0];
  const sequence = createMemo(() =>
    schedule(p().timeline ? current().clips : [], video()),
  );
  const duration = () => sequence().duration;
  const position = () => Math.min(cursor(), duration());
  const chosen = createMemo(
    () =>
      sequence().cues.find((c) => c.id === selected()) ?? sequence().cues[0],
  );
  const captionText = createMemo(() => subtitles(sequence()));
  createEffect(
    () =>
      mode() || !video() || !duration()
        ? undefined
        : {
            sequence: sequence(),
            time: Math.min(position(), Math.max(duration() - 0.001, 0)),
            files: p().files,
          },
    (state) => {
      if (!state) return;
      const cue = state.sequence.cues.find(
        (c) =>
          c.track === "picture" && c.at <= state.time && state.time < c.end,
      );
      if (!cue) return;
      const request = new AbortController();
      const timer = setTimeout(() => {
        if (!canvas) return;
        void scrub(
          canvas,
          state.files[cue.asset],
          cue,
          state.time,
          request.signal,
        ).catch(() => {
          if (!request.signal.aborted) toastStore.error(t("timeline.error"));
        });
      }, 75);
      return () => {
        clearTimeout(timer);
        request.abort();
      };
    },
  );
  const episodes = () => chapters(p().drafts[3], p().name);
  const save = (timeline: Timeline | undefined) =>
    creativeStore.edit(p().id, { timeline });
  function update(patch: Partial<Pick<Episode, "title" | "clips" | "script">>) {
    save(changeEpisode(timeline(), current().id, patch));
  }
  function selectEpisode(episodes: Episode[], active: string) {
    setSelected("");
    setCursor(0);
    canvas?.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
    save({ episodes, active });
  }
  async function run(
    type: Mode,
    callback: (signal: AbortSignal) => Promise<void>,
  ) {
    if (controller) return;
    controller = new AbortController();
    const signal = controller.signal;
    setMode(type);
    setProgress(0);
    try {
      await callback(signal);
    } catch {
      if (!signal.aborted) toastStore.error(t("timeline.error"));
    } finally {
      controller = undefined;
      setMode(undefined);
    }
  }
  function create(split: boolean) {
    const project = p();
    void run("adding", async (signal) => {
      const list = split
        ? episodes().map((part) => episode(part.title, part.content))
        : [
            episode(
              project.name,
              project.drafts[3],
              (await sequenceForFiles(project.files, video(), signal)).cues.map(
                ({ at: _at, end: _end, ...clip }) => clip,
              ),
            ),
          ];
      if (signal.aborted) return;
      const latest = creativeStore
        .items()
        .find((item) => item.id === project.id);
      if (!latest || latest.files !== project.files) throw Error();
      selectEpisode(list, list[0].id);
    });
  }
  function add() {
    const file = source();
    if (!file) return;
    void run("adding", async (signal) => {
      const clip = await clipFromFile(file, p().files.indexOf(file), signal);
      if (signal.aborted) return;
      clip.asset = p().files.indexOf(file);
      if (clip.asset === -1) return;
      setSelected(clip.id);
      update({ clips: [...current().clips, clip] });
    });
  }
  function separate() {
    const project = p(),
      ep = current(),
      cue = chosen();
    const file = project.files[cue.asset];
    void run("adding", async (signal) => {
      let result;
      try {
        result = await extractOriginal(file, cue, signal);
      } catch {
        if (!signal.aborted)
          toastStore.error(t("score.unsupported"), file.name);
        return;
      }
      if (signal.aborted) return;
      if (!result) {
        toastStore.error(t("score.silent"));
        return;
      }
      const latest = creativeStore
        .items()
        .find((item) => item.id === project.id);
      if (
        !latest?.timeline ||
        latest.timeline !== project.timeline ||
        latest.files[cue.asset] !== file
      ) {
        toastStore.error(t("score.changed"));
        return;
      }
      const audio = originalClip(
        cue,
        latest.files.length,
        result.file,
        result.duration,
      );
      const clips = ep.clips.map((c) =>
        c.id === cue.id ? { ...c, volume: 0 } : c,
      );
      clips.push(audio);
      creativeStore.edit(project.id, {
        files: [...latest.files, result.file],
        timeline: changeEpisode(latest.timeline, ep.id, { clips }),
      });
      setSelected(audio.id);
      toastStore.success(t("score.separated"), result.file.name);
    });
  }
  function changeClip(patch: Partial<Clip>) {
    update({
      clips: current().clips.map((c) =>
        c.id === chosen().id
          ? {
              ...c,
              ...patch,
              ...(patch.track === "voice"
                ? { score: undefined, duck: undefined, original: undefined }
                : {}),
              ...("start" in patch
                ? { voiceShot: undefined, originalShot: undefined }
                : {}),
            }
          : c,
      ),
    });
  }
  function move(offset: number) {
    const list = current().clips.slice();
    const index = list.findIndex((c) => c.id === chosen().id);
    const next = list
      .map((c, i) => ({ c, i }))
      .filter(
        ({ c, i }) => c.track === chosen().track && (i - index) * offset > 0,
      );
    const match = offset < 0 ? next[next.length - 1] : next[0];
    if (!match) return;
    [list[index], list[match.i]] = [list[match.i], list[index]];
    update({ clips: list });
  }
  function duplicate() {
    const list = current().clips.slice();
    const index = list.findIndex((c) => c.id === chosen().id);
    const copy = {
      ...list[index],
      voiceShot: undefined,
      originalShot: undefined,
      start: null,
      id: crypto.randomUUID(),
    };
    list.splice(index + 1, 0, copy);
    update({ clips: list });
    setSelected(copy.id);
  }
  function removeClip() {
    update({ clips: current().clips.filter((c) => c.id !== chosen().id) });
    setSelected("");
  }
  function transfer(still = false) {
    const clip = still ? chosen() : undefined;
    const prompt =
      script.value.slice(script.selectionStart, script.selectionEnd).trim() ||
      script.value.trim();
    const draft = draftFor(
      p(),
      video() ? "video" : "music",
      crypto.getRandomValues(new Uint32Array(1))[0],
    );
    creativeStore.edit(p().id, {
      generation: {
        ...draft,
        prompt: clip
          ? clip.motion?.prompt ||
            clip.prompt ||
            visualPrompt(p(), clip.caption || prompt || p().name)
          : video()
            ? visualPrompt(p(), prompt)
            : prompt,
        seed: clip?.motion?.seed ?? draft.seed,
        firstFrame: clip?.asset,
        lastFrame: clip?.motion?.link
          ? shotRows(p(), false).find((row) => row.key === clip.id)?.shot
              .lastFrame
          : undefined,
        replaceClipId: clip?.id,
        seconds: clip
          ? (clip.motion?.seconds ??
            Math.max(4, Math.min(15, Math.ceil(clip.duration))))
          : draft.seconds,
        episodeId: current().id,
      },
    });
    document
      .getElementById("project-generation")
      ?.scrollIntoView({ block: "center" });
  }
  function filename(e: Episode) {
    return p().name === e.title ? p().name : p().name + " - " + e.title;
  }
  function play(type: "preview" | "export" | "season") {
    const preview = type === "preview";
    const list = type === "season" ? timeline().episodes : [current()];
    const plan = list.map((e) => schedule(e.clips, video()));
    if (plan.some((s) => !s.duration)) {
      toastStore.error(t("timeline.incomplete"));
      return;
    }
    const total = plan.reduce((n, s) => n + s.duration, 0);
    const files = p().files;
    void run(type, async (signal) => {
      const zip =
        type === "season" ? new (await import("jszip")).default() : undefined;
      let elapsed = 0;
      for (const [i, e] of list.entries()) {
        const s = plan[i];
        const blob = await playSequence({
          files,
          sequence: s,
          signal,
          video: video(),
          preview: preview ? canvas : undefined,
          start: position() >= s.duration ? 0 : position(),
          progress: (time) => {
            if (preview) setCursor(time);
            setProgress((elapsed + time) / total);
          },
        });
        if (signal.aborted) return;
        if (blob && zip) {
          const base =
            String(i + 1).padStart(3, "0") +
            "-" +
            e.title.replace(/[\\/:*?"<>|]/g, "_");
          zip.file(base + ".webm", blob);
          const srt = subtitles(s);
          if (srt) zip.file(base + ".srt", srt);
        } else if (blob) download(blob, filename(e) + ".webm");
        elapsed += s.duration;
      }
      if (zip) {
        const result = await zip.generateAsync({ type: "blob" });
        if (!signal.aborted) download(result, p().name + "-WebM.zip");
      }
    });
  }
  return (
    <section class="space-y-4 rounded-xl border bg-background/60 p-4">
      <div class="flex flex-wrap items-center gap-2">
        <Scissors size={18} class="text-primary" />
        <h4 class="mr-auto font-medium">{t("timeline.title")}</h4>
        <Show when={mode()}>
          <span class="text-xs tabular-nums">
            {Math.floor(progress() * 100)}%
          </span>
          <button class={action} onClick={() => controller?.abort()}>
            <Square size={13} />
            {t(mode() === "preview" ? "timeline.stop" : "projects.cancel")}
          </button>
        </Show>
      </div>
      <fieldset class="min-w-0 space-y-3" disabled={!!mode()}>
        <Show
          when={!!p().timeline}
          fallback={
            <>
              <p class="text-sm text-muted-foreground">
                {t(video() ? "timeline.intro" : "timeline.musicIntro")}
              </p>
              <Show when={series()}>
                <p class="text-sm text-muted-foreground">
                  {t("timeline.splitHint")}
                </p>
              </Show>
              <div class="flex flex-wrap gap-2">
                <Button onClick={() => create(false)}>
                  {t("timeline.create")}
                </Button>
                <Show when={video()}>
                  <button
                    class={action}
                    onClick={() => {
                      const project = p();
                      const first = episode(project.name, project.drafts[3]);
                      selectEpisode([first], first.id);
                      requestAnimationFrame(() => {
                        const editor =
                          document.getElementById("project-storyboard");
                        if (editor instanceof HTMLDetailsElement) {
                          editor.open = true;
                          editor.scrollIntoView({ block: "center" });
                        }
                      });
                    }}
                  >
                    {t("board.start")}
                  </button>
                </Show>
                <Show when={series() && episodes().length > 1}>
                  <button class={action} onClick={() => create(true)}>
                    {t("timeline.split")} · {episodes().length}
                  </button>
                </Show>
              </div>
            </>
          }
        >
          <Show when={series()}>
            <div class="flex flex-wrap gap-2">
              <select
                class={select}
                aria-label={t("timeline.episode")}
                value={current().id}
                onChange={(e) =>
                  selectEpisode(timeline().episodes, e.currentTarget.value)
                }
              >
                <For each={timeline().episodes}>
                  {(ep) => (
                    <option value={ep.id} selected={current().id === ep.id}>
                      {timeline().episodes.indexOf(ep) + 1} · {ep.title}
                    </option>
                  )}
                </For>
              </select>
              <button
                class={action}
                onClick={() => {
                  const next = episode(
                    t("timeline.episode") +
                      " " +
                      (timeline().episodes.length + 1),
                  );
                  selectEpisode([...timeline().episodes, next], next.id);
                }}
              >
                <Plus size={14} />
                {t("timeline.addEpisode")}
              </button>
              <button
                class={action}
                disabled={timeline().episodes.length < 2}
                onClick={() => {
                  if (!confirm(t("timeline.confirmEpisode"))) return;
                  const list = timeline().episodes.filter(
                    (e) => e.id !== current().id,
                  );
                  selectEpisode(list, list[0].id);
                }}
              >
                {t("timeline.removeEpisode")}
              </button>
            </div>
          </Show>
          <Input
            value={current().title}
            aria-label={t("timeline.titleField")}
            onInput={(e) => update({ title: e.currentTarget.value })}
          />
          <Show when={video()}>
            <ProjectScore project={p()} />
          </Show>
          <details class="text-sm">
            <summary class="cursor-pointer font-medium">
              {t(series() ? "timeline.script" : "timeline.notes")}
            </summary>
            <textarea
              ref={script}
              class="my-2 w-full rounded-lg border bg-background p-3"
              aria-label={t("timeline.notes")}
              rows={5}
              value={current().script}
              onInput={(e) => update({ script: e.currentTarget.value })}
            />
            <p class="mb-2 text-xs text-muted-foreground">
              {t("timeline.sourceHint")}
            </p>
            <button
              class={action}
              disabled={!current().script.trim()}
              onClick={() => transfer()}
            >
              {t("timeline.transfer")}
            </button>
          </details>
          <div class="flex flex-wrap gap-2">
            <Show
              when={available().length}
              fallback={
                <p class="text-sm text-muted-foreground">
                  {t("timeline.empty")}
                </p>
              }
            >
              <select
                class={select + " max-w-full"}
                aria-label={t("timeline.asset")}
                value={p().files.indexOf(source())}
                onChange={(e) =>
                  setAsset(p().files[Number(e.currentTarget.value)])
                }
              >
                <For each={available()}>
                  {(f) => (
                    <option
                      value={p().files.indexOf(f)}
                      selected={source() === f}
                    >
                      {p().files.indexOf(f) + 1} · {f.name}
                    </option>
                  )}
                </For>
              </select>
              <button class={action} onClick={add}>
                <Plus size={14} />
                {t("timeline.add")}
              </button>
            </Show>
          </div>
          <Show when={duration() > 0}>
            <canvas
              ref={canvas}
              aria-label={t("timeline.preview")}
              class={
                video()
                  ? "mx-auto aspect-video w-full max-w-md rounded-lg bg-black"
                  : "hidden"
              }
            />
            <div class="flex items-center gap-3">
              <button class={action} onClick={() => play("preview")}>
                <Play size={14} />
                {t("timeline.preview")}
              </button>
              <input
                type="range"
                aria-label={t("timeline.cursor")}
                min={0}
                max={duration()}
                step="0.01"
                value={position()}
                onInput={(e) => setCursor(e.currentTarget.valueAsNumber)}
                class="min-w-12 flex-1 accent-primary"
              />
              <span class="font-mono text-xs">
                {format(position())} / {format(duration())}
              </span>
            </div>
          </Show>
          <TimelineTracks
            sequence={sequence()}
            files={p().files}
            position={position()}
            video={video()}
            selected={chosen()?.id}
            onSeek={setCursor}
            onSelect={(cue) => {
              setSelected(cue.id);
              setCursor(cue.at);
            }}
          />
          <p class="text-xs text-muted-foreground">
            {t("timeline.addTrack")}{" "}
            {t(video() ? "timeline.help" : "timeline.mixHelp")}
          </p>
          <Show when={!!chosen()}>
            <button
              class={action}
              disabled={!canSplit(chosen(), position())}
              onClick={() =>
                update({
                  clips: splitClip(current().clips, chosen(), position()),
                })
              }
            >
              <Scissors size={14} />
              {t("timeline.cut")}
            </button>
            <Show
              when={
                video() && p().files[chosen().asset]?.type.startsWith("image/")
              }
            >
              <button class={action} onClick={() => transfer(true)}>
                {t("projects.animateStill")}
              </button>
            </Show>
            <ClipInspector
              clip={chosen()}
              file={p().files[chosen().asset]}
              onEdit={changeClip}
              move={move}
              separate={separate}
              duplicate={duplicate}
              remove={removeClip}
            />
          </Show>
          <div class="flex flex-wrap gap-2">
            <Show when={!video()}>
              <Button
                disabled={!duration()}
                onClick={() =>
                  run("export", async (signal) => {
                    const name = filename(current());
                    const blob = await mixWave(
                      p().files,
                      sequence(),
                      signal,
                      setProgress,
                    );
                    if (!signal.aborted) download(blob, name + ".wav");
                  })
                }
              >
                {t("timeline.wave")}
              </Button>
            </Show>
            <Show
              when={sequence().cues.some(
                (c) =>
                  (c.track !== "picture" ||
                    (c.volume > 0 &&
                      p().files[c.asset]?.type.startsWith("video/"))) &&
                  c.at < duration(),
              )}
            >
              <Button
                variant="outline"
                title={t("score.stemHelp")}
                onClick={() => {
                  const name = filename(current()),
                    seq = sequence(),
                    files = p().files;
                  void run("export", async (signal) => {
                    const { output, skipped } = await renderStems(
                      files,
                      seq,
                      signal,
                      setProgress,
                    );
                    if (skipped.length)
                      toastStore.error(
                        t("score.unsupported"),
                        skipped.join(" · "),
                      );
                    if (!output.size) {
                      if (!skipped.length) toastStore.error(t("score.silent"));
                      return;
                    }
                    const Zip = (await import("jszip")).default;
                    const zip = new Zip();
                    for (const [path, data] of output) zip.file(path, data);
                    const result = await zip.generateAsync({ type: "blob" });
                    if (!signal.aborted) download(result, name + "-stems.zip");
                  });
                }}
              >
                {t("score.stems")}
              </Button>
            </Show>
            <Button disabled={!duration()} onClick={() => play("export")}>
              <Clapperboard size={16} />
              {t(series() ? "timeline.exportEpisode" : "projects.render")}
            </Button>
            <Show when={series() && timeline().episodes.length > 1}>
              <button class={action} onClick={() => play("season")}>
                {t("timeline.exportAll")}
              </button>
            </Show>
            <Show when={captionText()}>
              <button
                class={action}
                onClick={() =>
                  download(
                    new Blob([captionText()], {
                      type: "text/plain;charset=utf-8",
                    }),
                    filename(current()) + ".srt",
                  )
                }
              >
                {t("timeline.subtitles")}
              </button>
            </Show>
          </div>
          <div class="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
            {t("timeline.keepOpen")}
            <button
              class="underline"
              onClick={() => {
                if (confirm(t("timeline.confirmReset"))) {
                  save(undefined);
                  setCursor(0);
                  setSelected("");
                }
              }}
            >
              {t("timeline.reset")}
            </button>
          </div>
        </Show>
      </fieldset>
    </section>
  );
}
