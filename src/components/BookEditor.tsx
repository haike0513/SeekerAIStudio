import { createMemo, createSignal, For, Show, onCleanup } from "solid-js";
import { generateText } from "ai";
import { useNavigate } from "@solidjs/router";
import { getLanguageModel } from "@/lib/ai";
import { modelStore } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toastStore } from "@/lib/toast";
import {
  activeReferences,
  visualPrompt,
  reorder,
  type Project,
} from "@/lib/creative";
import {
  chapterBody,
  chapterContext,
  eligibleCover,
  picturePath,
  manuscript,
  manuscriptText,
  type Chapter,
} from "@/lib/manuscript";

interface Revision {
  source: string;
  start: number;
  end: number;
  text: string;
  original: string;
}
export default function BookEditor(props: {
  project: Project;
  write: (value: string) => void;
  next: () => void;
}) {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const key = "chapter-" + props.project.id;
  const [position, setPosition] = createSignal(
    Number(sessionStorage.getItem(key)) || 0,
  );
  const [instruction, setInstruction] = createSignal("");
  const pictures = createMemo(() =>
    props.project.files
      .map((file, i) => ({ file, i }))
      .filter((item) => eligibleCover(item.file)),
  );
  function illustrate(input: HTMLSelectElement) {
    if (!input.value) return;
    const i = Number(input.value);
    const file = props.project.files[i];
    input.value = "";
    const at = editor.selectionStart;
    const body = current().content;
    const caption = file.name.replace(/[\]\r\n]/g, " ").replace(/\.[^.]+$/, "");
    const insertion =
      "\n\n![" + caption + "](" + picturePath(file, i) + ")\n\n";
    edit({ content: body.slice(0, at) + insertion + body.slice(at) });
    requestAnimationFrame(() => {
      editor.focus();
      editor.setSelectionRange(at + insertion.length, at + insertion.length);
    });
  }
  const [busy, setBusy] = createSignal(false);
  const [revision, setRevision] = createSignal<Revision>();
  const source = () => props.project.drafts[3];
  const list = createMemo(() =>
    manuscript(source(), props.project.name || t("publishing.chapter")),
  );
  const index = () => Math.max(0, Math.min(list().length - 1, position()));
  const current = () => list()[index()];
  let editor!: HTMLTextAreaElement;
  let controller: AbortController | undefined;
  function cancel() {
    controller?.abort();
    setBusy(false);
    setRevision(undefined);
  }
  onCleanup(cancel);
  function select(n: number) {
    cancel();
    setPosition(n);
    sessionStorage.setItem(key, String(n));
    if (editor) editor.scrollTop = 0;
  }
  function save(chapters: Chapter[], n: number) {
    props.write(manuscriptText(chapters));
    select(n);
  }
  function edit(patch: Partial<Chapter>) {
    props.write(
      manuscriptText(
        list().map((c, i) => (i === index() ? { ...c, ...patch } : c)),
      ),
    );
  }
  function insert(split: boolean) {
    const n = index(),
      copy = list().slice(),
      c = current();
    const at = editor.selectionStart;
    if (split) copy[n] = { ...c, content: c.content.slice(0, at) };
    copy.splice(n + 1, 0, {
      title: t("publishing.chapter") + " " + (n + 2),
      content: split ? c.content.slice(at) : "",
    });
    save(copy, n + 1);
  }
  function remove() {
    if (!confirm(t("publishing.confirm"))) return;
    const n = index();
    save(
      list().filter((_, i) => i !== n),
      Math.max(0, n - 1),
    );
  }
  function draw() {
    const prompt =
      editor.value.slice(editor.selectionStart, editor.selectionEnd).trim() ||
      current().content;
    sessionStorage.removeItem("project-image-panel");
    sessionStorage.setItem(
      "project-image-prompt",
      visualPrompt(props.project, prompt),
    );
    navigate("/studio");
  }
  async function request(extend: boolean) {
    const req = new AbortController();
    controller = req;
    const original = source(),
      p = props.project,
      body = current().content;
    const selected = editor.selectionEnd > editor.selectionStart;
    const start = extend ? body.length : selected ? editor.selectionStart : 0;
    const end = !extend && selected ? editor.selectionEnd : body.length;
    setBusy(true);
    setRevision(undefined);
    try {
      const model = getLanguageModel(modelStore.getDefaultFullModelId());
      if (!model) throw Error(t("projects.empty"));
      const result = await generateText({
        model,
        abortSignal: req.signal,
        instructions: `Write original prose in ${p.publication?.language ?? locale()}. ${extend ? "Continue from the end of this chapter without repeating its existing text." : "Revise only the passage. If the chapter is empty, draft its body."} Follow the user's editing direction, outline and continuity. Preserve Markdown image lines exactly. Return only the new prose without a chapter heading, preamble, or code fences.`,
        prompt: JSON.stringify({
          ...chapterContext(p, list(), index(), start, end),
          continuity: activeReferences(p),
          direction: instruction(),
        }),
      });
      const text = result.text.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
      if (!text) throw Error(t("projects.empty"));
      if (!req.signal.aborted)
        setRevision({
          source: original,
          start,
          end,
          original: body.slice(start, end),
          text: (extend && body.trim() ? "\n\n" : "") + chapterBody(text),
        });
    } catch (e) {
      if (!req.signal.aborted)
        toastStore.error(
          t("projects.empty"),
          e instanceof Error ? e.message : undefined,
        );
    } finally {
      if (!req.signal.aborted) setBusy(false);
    }
  }
  function accept() {
    const r = revision();
    if (!r || r.source !== source()) return;
    const body = current().content;
    edit({ content: body.slice(0, r.start) + r.text + body.slice(r.end) });
    cancel();
  }
  return (
    <div class="space-y-3">
      <div class="flex flex-wrap items-center gap-2">
        <select
          class="min-w-0 max-w-full flex-1 rounded-lg border bg-background p-2 text-sm"
          aria-label={t("publishing.contents")}
          value={index()}
          onChange={(e) => select(Number(e.currentTarget.value))}
        >
          <For each={list().map((_, i) => i)}>
            {(i) => (
              <option selected={i === index()} value={i}>
                {i + 1} · {list()[i].title}
              </option>
            )}
          </For>
        </select>
        <span class="text-xs text-muted-foreground">
          {index() + 1} / {list().length} ·{" "}
          {current().content.replace(/\s/g, "").length} {t("publishing.count")}
        </span>
      </div>
      <div class="flex flex-wrap gap-2">
        <For each={[-1, 1]}>
          {(d) => (
            <Button
              size="sm"
              variant="outline"
              disabled={!list()[index() + d]}
              onClick={() => save(reorder(list(), index(), d), index() + d)}
            >
              {t(d < 0 ? "publishing.up" : "publishing.down")}
            </Button>
          )}
        </For>
        <Button size="sm" variant="outline" onClick={() => insert(false)}>
          {t("publishing.add")}
        </Button>
        <Button size="sm" variant="outline" onClick={() => insert(true)}>
          {t("publishing.split")}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          class="text-destructive"
          disabled={list().length <= 1}
          onClick={remove}
        >
          {t("publishing.remove")}
        </Button>
      </div>
      <Input
        aria-label={t("publishing.heading")}
        value={current().title}
        onChange={(e) => {
          const title = e.currentTarget.value.trim() || current().title;
          e.currentTarget.value = title;
          edit({ title });
        }}
      />
      <textarea
        ref={editor}
        aria-label={t("publishing.body")}
        class="min-h-80 w-full rounded-xl border bg-background p-4 font-serif leading-8"
        value={current().content}
        onInput={(e) => edit({ content: chapterBody(e.currentTarget.value) })}
      />
      <Show when={pictures().length}>
        <select
          class="block w-full min-w-0 rounded-lg border bg-background p-2 text-sm"
          aria-label={t("publishing.art")}
          onChange={(e) => illustrate(e.currentTarget)}
        >
          <option value="">{t("publishing.art")}</option>
          <For each={pictures()}>
            {(item) => (
              <option value={item.i}>
                {item.i + 1}. {item.file.name}
              </option>
            )}
          </For>
        </select>
      </Show>
      <Input
        placeholder={t("publishing.direction")}
        aria-label={t("publishing.direction")}
        value={instruction()}
        onInput={(e) => setInstruction(e.currentTarget.value)}
      />
      <div class="flex flex-wrap gap-2">
        <Show
          when={!busy()}
          fallback={<Button onClick={cancel}>{t("projects.cancel")}</Button>}
        >
          <Button onClick={() => void request(false)}>
            {t("publishing.revise")}
          </Button>
          <Button variant="outline" onClick={() => void request(true)}>
            {t("publishing.extend")}
          </Button>
        </Show>
        <Button
          variant="outline"
          disabled={!current().content.trim()}
          onClick={draw}
        >
          {t("projects.draw")}
        </Button>
        <Button class="ml-auto" variant="outline" onClick={props.next}>
          {t("projects.next")}
        </Button>
      </div>
      <p class="break-words text-xs leading-5 text-muted-foreground">
        {t("publishing.help")} · {modelStore.getDefaultFullModelId()}
      </p>
      <Show when={revision()}>
        {(r) => (
          <section class="space-y-3 rounded-lg border bg-primary/5 p-3">
            <Show when={r().original}>
              <details>
                <summary class="cursor-pointer text-sm">
                  {t("publishing.original")}
                </summary>
                <p class="whitespace-pre-wrap break-words">{r().original}</p>
              </details>
            </Show>
            <h4>{t("projects.suggest")}</h4>
            <p class="whitespace-pre-wrap break-words">{r().text}</p>
            <Show when={r().source !== source()}>
              <p role="alert" class="text-sm text-destructive">
                {t("publishing.stale")}
              </p>
            </Show>
            <div class="flex gap-2">
              <Button disabled={r().source !== source()} onClick={accept}>
                {t("publishing.accept")}
              </Button>
              <Button variant="ghost" onClick={cancel}>
                {t("projects.cancel")}
              </Button>
            </div>
          </section>
        )}
      </Show>
    </div>
  );
}
