import { createMemo, createSignal, Show, For } from "solid-js";
import { useNavigate } from "@solidjs/router";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { reorder, visualPrompt, type Project } from "@/lib/creative";
import {
  arrangements,
  lettering,
  missingArt,
  paginate,
  panel,
  type ComicBook,
  type ComicSheet,
  type Panel,
} from "@/lib/comic-layout";
import { sheetPng } from "@/lib/comic-render";
import { download } from "@/lib/project-export";
import { creativeStore } from "@/lib/store/creative-store";
import { toastStore } from "@/lib/toast";
import ComicPreview from "./ComicPreview";

const field =
  "block w-full min-w-0 rounded-lg border bg-background p-2 text-sm";
const controls = "flex flex-wrap items-center gap-2";
const sliders = ["size", "x", "y"] as const;
const focus = ["focusX", "focusY"] as const;

export default function ProjectComic(props: { project: Project }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [count, setCount] = createSignal(3);
  const [progress, setProgress] = createSignal(0);
  const book = () => props.project.comic!;
  const pages = () => book().pages;
  const pageIndex = createMemo(
    () =>
      props.project.comic?.pages.findIndex((s) =>
        s.panels.some((p) => p.id === book().selected),
      ) ?? 0,
  );
  const sheet = () => pages()[pageIndex()];
  const index = () => sheet().panels.findIndex((p) => p.id === book().selected);
  const current = () => sheet().panels[index()];
  const images = createMemo(() =>
    props.project.files
      .map((f, i) => ({ f, i }))
      .filter(({ f }) => f.type.startsWith("image/")),
  );
  const save = (comic?: ComicBook) =>
    creativeStore.edit(props.project.id, { comic });
  function select(selected: string) {
    save({ ...book(), selected });
  }
  function choose(n: number) {
    select(pages()[n].panels[0].id);
  }
  function update(change: Partial<ComicSheet>, selected = book().selected) {
    save({
      selected,
      pages: pages().map((s, i) =>
        i === pageIndex() ? { ...s, ...change } : s,
      ),
    });
  }
  function edit(change: Partial<Panel>) {
    update({
      panels: sheet().panels.map((p) =>
        p.id === book().selected ? { ...p, ...change } : p,
      ),
    });
  }
  function insert() {
    const item = panel();
    const list = pages().slice();
    list.splice(pageIndex() + 1, 0, { layout: "grid", panels: [item] });
    save({ pages: list, selected: item.id });
  }
  function remove() {
    if (!confirm(t("lettering.confirm"))) return;
    const remaining = sheet().panels.filter((p) => p.id !== book().selected);
    if (remaining.length) update({ panels: remaining }, remaining[0].id);
    else {
      const list = pages().filter((_, i) => i !== pageIndex());
      save({
        pages: list,
        selected: list[Math.min(pageIndex(), list.length - 1)].panels[0].id,
      });
    }
  }
  function draw() {
    sessionStorage.setItem("project-image-panel", current().id);
    sessionStorage.setItem(
      "project-image-prompt",
      visualPrompt(props.project, current().prompt),
    );
    navigate("/studio");
  }
  async function exportPages(all: boolean) {
    const project = props.project;
    const list = pages();
    let n = pageIndex();
    setProgress(n + 1);
    try {
      if (!all) {
        download(
          await sheetPng(list[n], project.files),
          project.name + "-" + (n + 1) + ".png",
        );
        return;
      }
      const Zip = (await import("jszip")).default;
      const zip = new Zip();
      for (n = 0; n < list.length; n++) {
        setProgress(n + 1);
        zip.file(
          String(n + 1).padStart(5, "0") + ".png",
          await sheetPng(list[n], project.files),
        );
      }
      download(
        await zip.generateAsync({ type: "blob" }),
        project.name + ".cbz",
      );
    } catch (err) {
      const reason = err instanceof Error ? err.message : "";
      toastStore.error(
        t("lettering.page") + " " + Math.min(n + 1, list.length),
        t(
          reason === "empty"
            ? "lettering.missing"
            : reason === "overflow"
              ? "lettering.long"
              : "lettering.error",
        ),
      );
    } finally {
      setProgress(0);
    }
  }
  return (
    <section class="space-y-3 rounded-xl border p-3 text-sm">
      <h4 class="font-semibold">{t("lettering.title")}</h4>
      <Show
        when={props.project.comic}
        fallback={
          <>
            <p class="text-muted-foreground">
              {t("lettering.syntax")} {t("lettering.intro")}
            </p>
            <div class={controls}>
              <label>
                {t("lettering.count")}{" "}
                <select
                  class="rounded border bg-background p-2"
                  value={count()}
                  onChange={(e) => setCount(Number(e.currentTarget.value))}
                >
                  <For each={[1, 2, 3, 4]}>
                    {(n) => (
                      <option value={n} selected={n === count()}>
                        {n}
                      </option>
                    )}
                  </For>
                </select>
              </label>
              <Button
                onClick={() =>
                  save(
                    paginate(
                      props.project.drafts[3],
                      props.project.files,
                      count(),
                    ),
                  )
                }
              >
                {t("lettering.start")}
              </Button>
              <Button
                variant="outline"
                onClick={() => save(paginate("", props.project.files, count()))}
              >
                {t("lettering.images")}
              </Button>
            </div>
          </>
        }
      >
        <div class={controls}>
          <select
            class="rounded-lg border bg-background p-2"
            aria-label={t("lettering.page")}
            value={pageIndex()}
            onChange={(e) => choose(Number(e.currentTarget.value))}
          >
            <For each={pages().map((_, i) => i)}>
              {(i) => (
                <option value={i} selected={i === pageIndex()}>
                  {t("lettering.page")} {i + 1} / {pages().length}
                </option>
              )}
            </For>
          </select>
          <For each={[-1, 1]}>
            {(offset) => (
              <Button
                size="sm"
                variant="outline"
                disabled={!pages()[pageIndex() + offset]}
                onClick={() =>
                  save({
                    ...book(),
                    pages: reorder(pages(), pageIndex(), offset),
                  })
                }
              >
                {t(offset < 0 ? "lettering.left" : "lettering.right")}
              </Button>
            )}
          </For>
          <Button size="sm" variant="outline" onClick={insert}>
            {t("lettering.addPage")}
          </Button>
          <span class="ml-auto text-xs text-muted-foreground">
            {t("lettering.empty")} · {missingArt(book())}
          </span>
        </div>
        <div class="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(260px,0.85fr)]">
          <ComicPreview
            sheet={sheet()}
            files={props.project.files}
            selected={book().selected}
            select={select}
          />
          <div class="min-w-0 space-y-3">
            <div class="grid grid-cols-2 gap-2">
              <select
                aria-label={t("lettering.layout")}
                class={field}
                value={sheet().layout}
                onChange={(e) =>
                  update({
                    layout: arrangements[e.currentTarget.selectedIndex],
                  })
                }
              >
                <For each={arrangements}>
                  {(v) => (
                    <option value={v} selected={sheet().layout === v}>
                      {t(`lettering.${v}` as const)}
                    </option>
                  )}
                </For>
              </select>
              <select
                aria-label={t("lettering.panel")}
                class={field}
                value={book().selected}
                onChange={(e) => select(e.currentTarget.value)}
              >
                <For each={sheet().panels.map((p) => p.id)}>
                  {(id, i) => (
                    <option value={id} selected={id === book().selected}>
                      {t("lettering.panel")} {i() + 1}
                    </option>
                  )}
                </For>
              </select>
            </div>
            <div class={controls}>
              <For each={[-1, 1]}>
                {(offset) => (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!sheet().panels[index() + offset]}
                    onClick={() =>
                      update({
                        panels: reorder(sheet().panels, index(), offset),
                      })
                    }
                  >
                    {t(offset < 0 ? "timeline.previous" : "timeline.next")}
                  </Button>
                )}
              </For>
              <Button
                variant="outline"
                size="sm"
                disabled={sheet().panels.length >= 4}
                onClick={() => {
                  const item = panel();
                  update({ panels: [...sheet().panels, item] }, item.id);
                }}
              >
                {t("lettering.add")}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={sheet().panels.length === 1 && pages().length === 1}
                onClick={remove}
              >
                {t("lettering.remove")}
              </Button>
            </div>
            <label class="block">
              {t("lettering.art")}
              <select
                aria-label={t("lettering.art")}
                class={field}
                value={current().asset ?? ""}
                onChange={(e) =>
                  edit({
                    asset:
                      e.currentTarget.value === ""
                        ? null
                        : Number(e.currentTarget.value),
                  })
                }
              >
                <option value="" selected={current().asset === null}>
                  {t("lettering.none")}
                </option>
                <For each={images()}>
                  {(item) => (
                    <option
                      value={item.i}
                      selected={current().asset === item.i}
                    >
                      {item.i + 1}. {item.f.name}
                    </option>
                  )}
                </For>
              </select>
            </label>
            <Show when={current().asset !== null}>
              <label class="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={current().fit === "contain"}
                  onChange={(e) =>
                    edit({ fit: e.currentTarget.checked ? "contain" : "cover" })
                  }
                />
                {t("lettering.contain")}
              </label>
              <div class="grid grid-cols-2 gap-2">
                <For each={focus}>
                  {(k) => (
                    <label class="text-xs">
                      {t(`lettering.${k}` as const)}
                      <input
                        type="range"
                        class="block w-full"
                        value={current()[k]}
                        onInput={(e) =>
                          edit({ [k]: e.currentTarget.valueAsNumber })
                        }
                      />
                    </label>
                  )}
                </For>
              </div>
            </Show>
            <textarea
              rows={2}
              class={field}
              placeholder={t("lettering.prompt")}
              aria-label={t("lettering.prompt")}
              value={current().prompt}
              onInput={(e) => edit({ prompt: e.currentTarget.value })}
            />
            <Button
              size="sm"
              variant="outline"
              disabled={!current().prompt.trim()}
              onClick={draw}
            >
              {t("projects.draw")}
            </Button>
            <div class="space-y-2 border-t pt-3">
              <select
                class={field}
                aria-label={t("lettering.type")}
                value={current().style}
                onChange={(e) =>
                  edit({ style: lettering[e.currentTarget.selectedIndex] })
                }
              >
                <For each={lettering}>
                  {(v) => (
                    <option value={v} selected={current().style === v}>
                      {t(`lettering.${v}` as const)}
                    </option>
                  )}
                </For>
              </select>
              <textarea
                rows={2}
                class={field}
                placeholder={t("lettering.text")}
                aria-label={t("lettering.text")}
                value={current().text}
                onInput={(e) => edit({ text: e.currentTarget.value })}
              />
              <div class="grid grid-cols-3 gap-2">
                <For each={sliders}>
                  {(k) => (
                    <label class="text-xs">
                      {t(`lettering.${k}` as const)}
                      <input
                        type="range"
                        min={k === "size" ? 26 : 0}
                        max={k === "size" ? 76 : 100}
                        class="block w-full"
                        value={current()[k]}
                        onInput={(e) =>
                          edit({ [k]: e.currentTarget.valueAsNumber })
                        }
                      />
                    </label>
                  )}
                </For>
              </div>
            </div>
          </div>
        </div>
        <div class={controls}>
          <Button
            disabled={!!progress()}
            onClick={() => void exportPages(true)}
          >
            {t("lettering.export")}
          </Button>
          <Button
            variant="outline"
            disabled={!!progress()}
            onClick={() => void exportPages(false)}
          >
            {t("lettering.png")}
          </Button>
          <Show when={progress()}>
            <span role="status">
              {progress()} / {pages().length}
            </span>
          </Show>
          <button
            class="ml-auto text-xs text-destructive"
            disabled={!!progress()}
            onClick={() => {
              if (confirm(t("lettering.resetHint"))) save();
            }}
          >
            {t("lettering.reset")}
          </button>
        </div>
      </Show>
    </section>
  );
}
