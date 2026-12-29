import { createSignal, createMemo, Show, For, onCleanup } from "solid-js";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n";
import { book, download } from "@/lib/project-export";
import { creativeStore } from "@/lib/store/creative-store";
import { toastStore } from "@/lib/toast";
import {
  publication,
  plates,
  eligibleCover,
  styles,
  languages,
  type Publication,
} from "@/lib/manuscript";
import type { Project } from "@/lib/creative";

const field =
  "block min-w-0 w-full rounded-lg border bg-background p-2 text-sm";
export default function BookPublication(props: { project: Project }) {
  const { t, locale } = useI18n();
  const config = () => props.project.publication ?? publication(locale());
  const images = createMemo(() => plates(props.project));
  async function markdown() {
    const project = props.project;
    const art = images();
    const text = project.drafts[3];
    if (!art.size)
      return download(
        new Blob([text], { type: "text/markdown;charset=utf-8" }),
        project.name + ".md",
      );
    setBusy(true);
    try {
      const Zip = (await import("jszip")).default;
      const zip = new Zip();
      zip.file("book.md", text);
      for (const [path, file] of art) zip.file(path, file);
      const result = await zip.generateAsync({ type: "blob" });
      if (!disposed) download(result, project.name + "-Markdown.zip");
    } catch {
      toastStore.error(t("projects.failed"));
    } finally {
      if (!disposed) setBusy(false);
    }
  }
  const covers = createMemo(() =>
    props.project.files
      .map((file, i) => ({ file, i }))
      .filter((item) => eligibleCover(item.file)),
  );
  const [preview, setPreview] = createSignal<{
    project: Project;
    url: string;
  }>();
  const [busy, setBusy] = createSignal(false);
  let disposed = false;
  function close() {
    const current = preview();
    if (current) URL.revokeObjectURL(current.url);
    setPreview(undefined);
  }
  onCleanup(() => {
    disposed = true;
    close();
  });
  function edit(change: Partial<Publication>) {
    close();
    creativeStore.edit(props.project.id, {
      publication: { ...config(), ...change },
    });
  }
  async function render(mode: "read" | "html" | "epub") {
    const p = props.project;
    setBusy(true);
    try {
      const blob = await book(p, locale(), mode !== "epub");
      if (disposed) return;
      if (mode === "read") {
        close();
        if (p === props.project)
          setPreview({ project: p, url: URL.createObjectURL(blob) });
      } else download(blob, p.name + "." + mode);
    } catch {
      toastStore.error(t("projects.failed"));
    } finally {
      if (!disposed) setBusy(false);
    }
  }
  const empty = () => busy() || !props.project.drafts[3].trim();
  const opened = () => preview()?.project === props.project;
  return (
    <section class="space-y-3 rounded-xl border p-3 text-sm">
      <h4 class="font-semibold">{t("publishing.title")}</h4>
      <Input
        aria-label={t("publishing.subtitle")}
        placeholder={t("publishing.subtitle")}
        value={config().subtitle}
        onInput={(e) => edit({ subtitle: e.currentTarget.value })}
      />
      <textarea
        class={field}
        rows={3}
        placeholder={t("publishing.description")}
        aria-label={t("publishing.description")}
        value={config().description}
        onInput={(e) => edit({ description: e.currentTarget.value })}
      />
      <div class="grid min-w-0 gap-2 sm:grid-cols-2">
        <label>
          {t("publishing.language")}
          <select
            class={field}
            aria-label={t("publishing.language")}
            value={config().language}
            onChange={(e) =>
              edit({ language: languages[e.currentTarget.selectedIndex] })
            }
          >
            <For each={languages}>
              {(v) => (
                <option value={v} selected={config().language === v}>
                  {v}
                </option>
              )}
            </For>
          </select>
        </label>
        <label>
          {t("publishing.style")}
          <select
            class={field}
            aria-label={t("publishing.style")}
            value={config().style}
            onChange={(e) =>
              edit({ style: styles[e.currentTarget.selectedIndex] })
            }
          >
            <For each={styles}>
              {(v) => (
                <option value={v} selected={config().style === v}>
                  {t(`publishing.${v}` as const)}
                </option>
              )}
            </For>
          </select>
        </label>
      </div>
      <label class="block">
        {t("publishing.cover")}
        <select
          class={field}
          aria-label={t("publishing.cover")}
          value={config().cover ?? "none"}
          onChange={(e) => {
            const value = e.currentTarget.value;
            edit({
              cover:
                value === "auto"
                  ? "auto"
                  : value === "none"
                    ? null
                    : Number(value),
            });
          }}
        >
          <option value="auto" selected={config().cover === "auto"}>
            {t("publishing.auto")}
          </option>
          <option value="none" selected={config().cover === null}>
            {t("publishing.none")}
          </option>
          <For each={covers()}>
            {(item) => (
              <option value={item.i} selected={config().cover === item.i}>
                {item.i + 1}. {item.file.name}
              </option>
            )}
          </For>
        </select>
      </label>
      <div class="flex flex-wrap gap-2">
        <Button disabled={empty()} onClick={() => void render("epub")}>
          EPUB
        </Button>
        <Button
          variant="outline"
          disabled={empty()}
          onClick={() => (opened() ? close() : void render("read"))}
        >
          {t(opened() ? "publishing.close" : "publishing.preview")}
        </Button>
        <Button
          variant="outline"
          disabled={empty()}
          onClick={() => void render("html")}
        >
          {t("publishing.html")}
        </Button>
        <Button
          variant="outline"
          disabled={empty()}
          onClick={() => void markdown()}
        >
          {t(images().size ? "publishing.zip" : "publishing.markdown")}
        </Button>
      </div>
      <Show when={opened()}>
        <iframe
          class="h-[65vh] w-full rounded-lg border bg-white"
          title={t("publishing.preview")}
          sandbox=""
          src={preview()?.url}
        />
      </Show>
    </section>
  );
}
