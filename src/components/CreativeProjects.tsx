import { createMemo, createSignal, For, onCleanup, Show } from "solid-js";
import { useNavigate } from "@solidjs/router";
import {
  BookOpen,
  BookText,
  Clapperboard,
  Gamepad2,
  Image,
  Music,
  PanelsTopLeft,
  Tv,
  Sparkles,
  Plus,
  ArrowRight,
  Download,
} from "@lucide/solid";
import { generateText } from "ai";
import { getLanguageModel } from "@/lib/ai";
import { modelStore } from "@/lib/store";
import { onMount } from "@/lib/solid-compat";
import { useI18n } from "@/lib/i18n";
import { toastStore } from "@/lib/toast";
import {
  activeReferences,
  bookEdition,
  visualPrompt,
  media,
  newProject,
  type Medium,
  type Project,
} from "@/lib/creative";
import ProjectReferences from "./ProjectReferences";
import ProjectComic from "./ProjectComic";
import PictureBatch from "./PictureBatch";
import StoryEditor from "./StoryEditor";
import BookEditor from "./BookEditor";
import BookPublication from "./BookPublication";
import {
  outlineHeadings,
  plates,
  readManuscript,
  manuscriptText,
} from "@/lib/manuscript";
import { creativeStore } from "@/lib/store/creative-store";
import StoryboardEditor from "./StoryboardEditor";
import MotionBatch from "./MotionBatch";
import ProjectDubbing from "./ProjectDubbing";
import ProjectGeneration from "./ProjectGeneration";
import { archive, comic, download, portableGame } from "@/lib/project-export";
import { playSequence, sequenceForFiles } from "@/lib/timeline-player";
import ProjectTimeline from "./ProjectTimeline";
import { restoreArchive } from "@/lib/project-import";
import { getAllProjects } from "@/features/novel/stores/enhanced-novel-store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import ProductionQueue from "./ProductionQueue";
import AdaptationBatch from "./AdaptationBatch";
import ProjectResources from "./ProjectResources";
import ProjectAssets from "./ProjectAssets";

const icons = {
  image: Image,
  novel: BookText,
  music: Music,
  film: Clapperboard,
  series: Tv,
  game: Gamepad2,
  comic: PanelsTopLeft,
  ebook: BookOpen,
};
const secondary =
  "rounded-lg border px-3 py-2 text-sm transition-colors hover:bg-muted disabled:opacity-50";
const panel = "rounded-2xl border bg-card/80 p-5 shadow-sm";
const steps = [0, 1, 2, 3, 4] as const;

export default function CreativeProjects() {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  let editor!: HTMLTextAreaElement;
  const { items, failed, save } = creativeStore;
  const [ready, setReady] = createSignal(false);
  const [id, setId] = createSignal("");
  const [kind, setKind] = createSignal<Medium>("image");
  const [name, setName] = createSignal("");
  const [source, setSource] = createSignal<Project>();
  const [suggestion, setSuggestion] = createSignal("");
  const [baseline, setBaseline] = createSignal("");
  const [fromAI, setFromAI] = createSignal(false);
  const stale = () => baseline() !== draft();
  const [busy, setBusy] = createSignal(false);
  const [chapterMode, setChapterMode] = createSignal(false);
  const [packing, setPacking] = createSignal(false);
  const [importing, setImporting] = createSignal(false);
  async function restore(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    setImporting(true);
    input.value = "";
    try {
      const restored = await restoreArchive(file);
      const persisted = await save(restored);
      open(restored.id);
      if (persisted) toastStore.success(t("projects.restored"), restored.name);
    } catch {
      toastStore.error(t("projects.invalidArchive"));
    } finally {
      setImporting(false);
    }
  }
  const [rendering, setRendering] = createSignal<AbortController>();
  onCleanup(() => rendering()?.abort());
  const current = createMemo(() => items().find((x) => x.id === id()));
  const project = () => current()!;
  const step = () => project().step;
  const draft = () => project().drafts[step()] ?? "";
  const isBook = () => ["novel", "ebook"].includes(project().kind);
  const label = (k: Medium) => t(`projects.${k}` as const);
  const stage = (i: (typeof steps)[number]) =>
    i === 0
      ? t("projects.brief")
      : i === 4
        ? t("projects.finish")
        : t(`projects.${project().kind}${i}` as const);
  const hint = () =>
    step() !== 3
      ? t("projects.hint")
      : isBook()
        ? t("projects.bookHint")
        : project().kind === "comic"
          ? t("lettering.syntax")
          : project().kind === "game"
            ? t("projects.syntax")
            : project().kind === "series"
              ? t("timeline.splitHint")
              : t("projects.hint");
  let controller: AbortController | undefined;
  onCleanup(() => controller?.abort());
  async function importText(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    reset();
    setFromAI(false);
    const request = new AbortController();
    controller = request;
    setBusy(true);
    setBaseline(draft());
    try {
      const text = await readManuscript(file);
      if (!request.signal.aborted) setSuggestion(text);
    } catch {
      if (!request.signal.aborted)
        toastStore.error(t("publishing.importError"));
    } finally {
      if (!request.signal.aborted) setBusy(false);
    }
  }
  async function edition() {
    const original = project();
    const copy = bookEdition(original);
    setPacking(true);
    try {
      if ((await save(copy)) && id() === original.id) open(copy.id);
    } finally {
      setPacking(false);
    }
  }
  function reset() {
    rendering()?.abort();
    controller?.abort();
    setBusy(false);
    setSuggestion("");
  }
  function open(value: string) {
    reset();
    setChapterMode(false);
    setId(value);
    sessionStorage.setItem("creative-id", value);
    setSource(undefined);
    setName("");
  }
  onMount(() => {
    creativeStore
      .load()
      .then(() => {
        setId(sessionStorage.getItem("creative-id") ?? "");
        setReady(true);
      })
      .catch(() => toastStore.error(t("projects.failed")));
  });
  function edit(changes: Partial<Project>) {
    creativeStore.edit(id(), changes);
  }
  function write(text: string) {
    const drafts = project().drafts.slice();
    drafts[step()] = text;
    edit({ drafts });
  }
  function jump(i: number) {
    reset();
    edit({ step: i });
  }
  async function remove() {
    if (!confirm(t("projects.confirm"))) return;
    const key = id();
    if ((await creativeStore.remove(key)) && id() === key) open("");
  }
  async function assist() {
    reset();
    setFromAI(true);
    setBaseline(draft());
    const request = new AbortController();
    controller = request;
    setBusy(true);
    try {
      const model = getLanguageModel(modelStore.getDefaultFullModelId());
      if (!model) throw Error(t("projects.empty"));
      const p = project();
      const result = await generateText({
        model,
        abortSignal: request.signal,
        instructions: `Create original work in ${p.publication?.language ?? locale()} for the specified stage. Use earlier stages as context. Develop or revise the current draft. Return only the deliverable without a preamble or code fences. ${step() === 3 ? hint() : isBook() && step() === 2 ? "Begin each planned chapter with a level-one Markdown heading (# title) followed by its outline." : ""}`,
        prompt: JSON.stringify({
          title: p.name,
          medium: label(p.kind),
          continuity: activeReferences(p),
          task: stage(steps[p.step]),
          context: p.drafts
            .slice(0, p.step + 1)
            .map((text, i) => ({ stage: stage(steps[i]), text })),
        }),
      });
      const output = result.text
        .replace(/<think>[\s\S]*?<\/think>/g, "")
        .trim();
      if (!output) throw Error(t("projects.empty"));
      if (!request.signal.aborted) setSuggestion(output);
    } catch (err) {
      if (!request.signal.aborted)
        toastStore.error(
          t("projects.empty"),
          err instanceof Error ? err.message : undefined,
        );
    } finally {
      if (!request.signal.aborted) setBusy(false);
    }
  }
  async function render() {
    const p = project();
    const job = new AbortController();
    setRendering(job);
    try {
      const video = p.kind !== "music";
      const sequence = await sequenceForFiles(p.files, video, job.signal);
      const blob = await playSequence({
        files: p.files,
        sequence,
        video,
        signal: job.signal,
      });
      if (blob && !job.signal.aborted) download(blob, p.name + ".webm");
    } catch {
      if (!job.signal.aborted) toastStore.error(t("projects.failed"));
    } finally {
      setRendering(undefined);
    }
  }
  async function deliver(format: "zip" | "html" | "cbz") {
    const p = project();
    setPacking(true);
    try {
      const restart = t("projects.restart");
      const blob =
        format === "cbz"
          ? await comic(p.files)
          : format === "zip"
            ? await archive(p, restart)
            : new Blob([await portableGame(p, restart)], {
                type: "text/html;charset=utf-8",
              });
      download(blob, p.name + "." + format);
    } catch {
      toastStore.error(
        t(format === "html" ? "projects.invalid" : "projects.failed"),
      );
    } finally {
      setPacking(false);
    }
  }
  return (
    <div class="space-y-5">
      <Show when={failed()}>
        <p role="alert" class="text-destructive">
          {t("projects.failed")}
        </p>
      </Show>
      <div class="flex flex-wrap items-center gap-3">
        <h2 class="mr-auto pl-8 text-xl font-semibold tracking-tight sm:pl-0 sm:text-2xl">
          {t("projects.title")}
        </h2>
        <select
          class={secondary + " max-w-40 bg-background sm:max-w-60"}
          aria-label={t("projects.title")}
          value={current()?.id ?? ""}
          onChange={(e) => open(e.currentTarget.value)}
        >
          <option value="">{t("projects.new")}</option>
          <For each={items()}>
            {(p) => (
              <option value={p.id} selected={p.id === id()}>
                {label(p.kind)} · {p.name}
              </option>
            )}
          </For>
        </select>
        <label class={secondary + " cursor-pointer focus-within:ring-2"}>
          {t(importing() ? "projects.importing" : "projects.restore")}
          <input
            class="sr-only"
            type="file"
            accept=".zip"
            disabled={!ready() || importing()}
            onChange={(e) => restore(e.currentTarget)}
          />
        </label>
        <Button onClick={() => open("")}>
          <Plus size={16} />
          {t("projects.new")}
        </Button>
      </div>
      <Show when={ready()}>
        <Show when={items().length}>
          <ProductionQueue current={current()} open={open} />
        </Show>
        <Show
          when={!!current()}
          fallback={
            <form
              class={panel + " space-y-5"}
              onSubmit={(e) => {
                e.preventDefault();
                if (!name().trim()) return;
                const p = newProject(kind(), name(), source());
                save(p);
                open(p.id);
              }}
            >
              <h3 class="font-semibold">
                {source()
                  ? t("projects.adapt") + " · " + source()?.name
                  : t("projects.new")}
              </h3>
              <div class="grid grid-cols-2 gap-3 md:grid-cols-4">
                <For each={media}>
                  {(k) => {
                    const Icon = icons[k];
                    return (
                      <button
                        type="button"
                        aria-pressed={kind() === k ? "true" : "false"}
                        onClick={() => setKind(k)}
                        class="flex flex-col gap-4 rounded-xl border p-4 text-left transition-colors hover:bg-muted aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-primary"
                      >
                        <Icon size={23} />
                        <span class="font-medium">{label(k)}</span>
                      </button>
                    );
                  }}
                </For>
              </div>
              <div class="flex gap-3">
                <Input
                  required
                  maxlength={100}
                  aria-label={t("projects.name")}
                  placeholder={t("projects.name")}
                  value={name()}
                  onInput={(e) => setName(e.currentTarget.value)}
                />
                <Button type="submit" disabled={!name().trim()}>
                  {t("projects.start")}
                  <ArrowRight size={16} />
                </Button>
              </div>
            </form>
          }
        >
          <div class="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[14rem_minmax(0,1fr)]">
            <aside
              class={
                panel +
                " grid min-w-0 grid-cols-2 gap-2 self-start lg:grid-cols-1 lg:gap-3"
              }
            >
              <p class="col-span-full text-sm font-medium text-primary">
                {label(project().kind)}
              </p>
              <Input
                aria-label={t("projects.name")}
                maxlength={100}
                value={project().name}
                onInput={(e) => edit({ name: e.currentTarget.value })}
              />
              <Input
                placeholder={t("projects.author")}
                aria-label={t("projects.author")}
                value={project().author}
                onInput={(e) => edit({ author: e.currentTarget.value })}
              />
              <nav class="col-span-full grid grid-cols-2 gap-1 border-y py-2 sm:grid-cols-3 lg:grid-cols-1 lg:py-3">
                <For each={steps}>
                  {(i) => (
                    <button
                      aria-current={step() === i ? "step" : undefined}
                      class="flex w-full gap-2 rounded-lg p-2 text-left text-sm hover:bg-muted aria-[current=step]:bg-primary/10 aria-[current=step]:text-primary"
                      onClick={() => jump(i)}
                    >
                      <span>
                        {project().drafts[i]?.trim() ? "✓" : "0" + (i + 1)}
                      </span>
                      {stage(i)}
                    </button>
                  )}
                </For>
              </nav>
              <button
                class={secondary + " w-full"}
                onClick={() => {
                  const p = project();
                  open("");
                  setSource(p);
                  setName(p.name);
                  setKind(p.kind);
                }}
              >
                {t("projects.adapt")}
              </button>
              <button
                class="w-full text-xs text-destructive disabled:opacity-40"
                disabled={creativeStore.submitting().includes(id())}
                onClick={remove}
              >
                {t("projects.remove")}
              </button>
            </aside>
            <section class={panel + " min-w-0 space-y-4"}>
              <div class="flex flex-wrap items-center justify-between gap-2">
                <h3 class="text-lg font-semibold">{stage(steps[step()])}</h3>
                <small class="text-muted-foreground">
                  {!failed() && t("projects.save")}
                </small>
              </div>
              <For each={[project().id]}>
                {() => (
                  <>
                    <AdaptationBatch project={project()} open={open} />
                    <ProjectResources project={project()} />
                  </>
                )}
              </For>
              <ProjectReferences
                files={project().files}
                cards={project().references ?? []}
                onChange={(references, files) =>
                  edit(files ? { references, files } : { references })
                }
              />
              <Show
                when={step() < 4}
                fallback={
                  <>
                    <Show
                      when={["music", "series", "film"].includes(
                        project().kind,
                      )}
                    >
                      <For each={[project().id]}>
                        {() => (
                          <>
                            <ProjectTimeline project={project()} />
                            <Show
                              when={
                                project().kind !== "music" && project().timeline
                              }
                            >
                              <For each={[project().timeline!.active]}>
                                {() => <StoryboardEditor project={project()} />}
                              </For>
                            </Show>
                            <Show
                              when={
                                project().kind !== "music" &&
                                (project().timeline ||
                                  project().jobs?.some((j) => j.shots))
                              }
                            >
                              <MotionBatch project={project()} />
                            </Show>
                          </>
                        )}
                      </For>
                    </Show>
                    <Show when={project().kind === "comic"}>
                      <ProjectComic project={project()} />
                    </Show>
                    <Show when={isBook()}>
                      <Show
                        when={
                          project().kind === "novel" &&
                          project().drafts[3].trim()
                        }
                      >
                        <Button
                          disabled={packing()}
                          variant="outline"
                          onClick={() => void edition()}
                        >
                          {t("library.publish")}
                        </Button>
                      </Show>
                      <For each={[project().id]}>
                        {() => <BookPublication project={project()} />}
                      </For>
                    </Show>
                    <For each={[project().id]}>
                      {() => <PictureBatch project={project()} />}
                    </For>
                    <For each={[project().id]}>
                      {() => <ProjectDubbing project={project()} />}
                    </For>
                    <ProjectGeneration project={project()} />
                    <Show when={project().kind === "game"}>
                      <p class="text-sm text-muted-foreground">
                        {t(
                          project().scenePictures
                            ? "pictures.sceneInfo"
                            : "projects.gameMedia",
                        )}
                      </p>
                    </Show>
                    <ProjectAssets
                      projectId={project().id}
                      files={project().files}
                      onChange={(files) => {
                        const p = project();
                        if (
                          isBook() &&
                          files.length < p.files.length &&
                          [...plates(p).values()].some(
                            (file) => !files.includes(file),
                          ) &&
                          !confirm(t("publishing.unlink"))
                        )
                          return;
                        if (
                          files.length < p.files.length &&
                          p.comic?.pages.some((page) =>
                            page.panels.some(
                              (panel) =>
                                panel.asset !== null &&
                                !files.includes(p.files[panel.asset]),
                            ),
                          ) &&
                          !confirm(t("lettering.unlink"))
                        )
                          return;
                        if (
                          files.length < p.files.length &&
                          p.timeline?.episodes.some((e) =>
                            e.clips.some(
                              (c) => !files.includes(p.files[c.asset]),
                            ),
                          ) &&
                          !confirm(t("timeline.assetWarning"))
                        )
                          return;
                        if (
                          p.references?.some(
                            (card) =>
                              card.asset !== undefined &&
                              !files.includes(p.files[card.asset]),
                          ) &&
                          !confirm(t("resources.unlink"))
                        )
                          return;
                        edit({ files });
                      }}
                    />
                    <Show
                      when={
                        !project().timeline &&
                        ["music", "film", "series"].includes(project().kind)
                      }
                    >
                      <p class="text-sm text-muted-foreground">
                        {t(
                          project().kind === "music"
                            ? "projects.musicHint"
                            : "projects.videoHint",
                        )}
                      </p>
                      <Button
                        disabled={
                          !rendering() &&
                          !project().files.some((f) =>
                            project().kind === "music"
                              ? f.type.startsWith("audio/")
                              : /^(image|video)\//.test(f.type),
                          )
                        }
                        onClick={() =>
                          rendering() ? rendering()?.abort() : render()
                        }
                      >
                        {t(rendering() ? "projects.cancel" : "projects.render")}
                      </Button>
                    </Show>
                    <p class="text-sm text-muted-foreground">
                      {t("projects.package")}
                    </p>
                    <div class="flex flex-wrap gap-2">
                      <Button
                        disabled={packing()}
                        onClick={() => deliver("zip")}
                      >
                        <Download size={16} />
                        {t("projects.export")}
                      </Button>
                      <Show
                        when={project().kind === "comic" && !project().comic}
                      >
                        <Button
                          disabled={
                            packing() ||
                            !project().files.some((f) =>
                              f.type.startsWith("image/"),
                            )
                          }
                          onClick={() => deliver("cbz")}
                        >
                          {t("projects.comicExport")}
                        </Button>
                      </Show>
                      <Show when={project().kind === "game"}>
                        <Button
                          disabled={packing()}
                          onClick={() => deliver("html")}
                        >
                          {t("projects.play")}
                        </Button>
                      </Show>
                    </div>
                  </>
                }
              >
                <Show when={isBook() && step() === 3}>
                  <Button
                    variant="outline"
                    onClick={() => {
                      reset();
                      setChapterMode(!chapterMode());
                    }}
                  >
                    {t(chapterMode() ? "publishing.full" : "publishing.edit")}
                  </Button>
                </Show>
                <Show when={isBook() && step() === 3 && chapterMode()}>
                  <For each={[project().id]}>
                    {() => (
                      <BookEditor
                        project={project()}
                        write={write}
                        next={() => jump(4)}
                      />
                    )}
                  </For>
                </Show>
                <Show when={!(isBook() && step() === 3 && chapterMode())}>
                  <Show when={isBook() && step() === 3}>
                    <div class="flex flex-wrap gap-2">
                      <label
                        class={
                          secondary +
                          " relative cursor-pointer text-sm focus-within:ring-2"
                        }
                      >
                        {t("publishing.import")}
                        <input
                          type="file"
                          accept=".txt,.md,.markdown"
                          disabled={busy()}
                          class="absolute inset-0 w-full cursor-pointer opacity-0"
                          onChange={(e) => void importText(e.currentTarget)}
                        />
                      </label>
                      <Show when={outlineHeadings(project().drafts[2]).length}>
                        <Button
                          variant="outline"
                          disabled={busy()}
                          onClick={() => {
                            setFromAI(false);
                            setBaseline(draft());
                            setSuggestion(
                              manuscriptText(
                                outlineHeadings(project().drafts[2]).map(
                                  (title) => ({ title, content: "" }),
                                ),
                              ),
                            );
                          }}
                        >
                          {t("publishing.outline")}
                        </Button>
                      </Show>
                    </div>
                  </Show>
                  <Show
                    when={isBook() && step() === 3 && getAllProjects().length}
                  >
                    <select
                      class={secondary + " w-full bg-background"}
                      disabled={busy()}
                      onChange={(e) => {
                        const found = getAllProjects().find(
                          (x) => x.id === e.currentTarget.value,
                        );
                        if (found) {
                          setFromAI(false);
                          setBaseline(draft());
                          setSuggestion(
                            [...found.chapters]
                              .sort((a, b) => a.order - b.order)
                              .map((c) => "# " + c.title + "\n" + c.content)
                              .join("\n\n"),
                          );
                        }
                        e.currentTarget.value = "";
                      }}
                    >
                      <option value="">{t("projects.reading")}</option>
                      <For each={getAllProjects()}>
                        {(p) => (
                          <option value={p.id}>{p.metadata.title}</option>
                        )}
                      </For>
                    </select>
                  </Show>
                  <Show when={step() === 3 && project().kind === "game"}>
                    <For each={[project().id]}>
                      {() => <StoryEditor project={project()} write={write} />}
                    </For>
                  </Show>
                  <p class="text-sm text-muted-foreground">{hint()}</p>
                  <textarea
                    id="creative-draft"
                    ref={editor}
                    aria-label={stage(steps[step()])}
                    class="min-h-72 w-full rounded-xl border bg-background p-4 leading-7 focus-visible:ring-2 focus-visible:ring-primary"
                    value={draft()}
                    onInput={(e) => write(e.currentTarget.value)}
                  />
                  <div class="flex flex-wrap items-center gap-2">
                    <Button onClick={() => (busy() ? reset() : assist())}>
                      <Sparkles size={16} />
                      {busy() ? t("projects.cancel") : t("projects.ai")}
                    </Button>
                    <button
                      class={secondary}
                      onClick={() => navigate("/models")}
                    >
                      {t("projects.model")}
                    </button>
                    <button
                      class={secondary}
                      disabled={!draft().trim()}
                      onClick={() => {
                        const selection = editor.value
                          .slice(editor.selectionStart, editor.selectionEnd)
                          .trim();
                        sessionStorage.removeItem("project-image-panel");
                        sessionStorage.setItem(
                          "project-image-prompt",
                          visualPrompt(project(), selection || draft()),
                        );
                        navigate("/studio");
                      }}
                    >
                      {t("projects.draw")}
                    </button>
                    <Button class="ml-auto" onClick={() => jump(step() + 1)}>
                      {t("projects.next")}
                      <ArrowRight size={16} />
                    </Button>
                  </div>
                  <p class="break-all text-xs text-muted-foreground">
                    {t("projects.review")} ·{" "}
                    {modelStore.getDefaultFullModelId()}
                  </p>
                  <Show when={suggestion()}>
                    <div class="space-y-3 rounded-xl border bg-primary/5 p-4">
                      <h4>
                        {t(fromAI() ? "projects.suggest" : "timeline.preview")}
                      </h4>
                      <Show when={stale()}>
                        <p role="alert" class="text-sm text-destructive">
                          {t("publishing.stale")}
                        </p>
                      </Show>
                      <pre class="max-h-80 overflow-auto whitespace-pre-wrap break-words font-sans text-sm leading-6">
                        {suggestion()}
                      </pre>
                      <div class="flex flex-wrap gap-2">
                        <Button
                          disabled={stale()}
                          onClick={() => {
                            write(suggestion());
                            reset();
                          }}
                        >
                          {t("projects.apply")}
                        </Button>
                        <button
                          class={secondary}
                          onClick={() => {
                            write(draft() + "\n\n" + suggestion());
                            reset();
                          }}
                        >
                          {t("projects.append")}
                        </button>
                        <button class={secondary} onClick={reset}>
                          {t("projects.cancel")}
                        </button>
                      </div>
                    </div>
                  </Show>
                </Show>
              </Show>
            </section>
          </div>
        </Show>
      </Show>
    </div>
  );
}
