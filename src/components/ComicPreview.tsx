import { createEffect, createMemo, createSignal, Show, For } from "solid-js";
import { useI18n } from "@/lib/i18n";
import { frames, paper, type ComicSheet } from "@/lib/comic-layout";
import { decodeSheet, paintSheet } from "@/lib/comic-render";

export default function ComicPreview(props: {
  sheet: ComicSheet;
  files: File[];
  selected: string;
  select: (id: string) => void;
}) {
  const { t } = useI18n();
  let canvas!: HTMLCanvasElement;
  const [problem, setProblem] = createSignal("");
  const [loaded, setLoaded] = createSignal<Map<number, ImageBitmap>>();
  // 文字和裁切调整只重绘，不重复解码原图。
  const key = createMemo(() =>
    props.sheet.panels.map((p) => p.asset ?? "-").join(","),
  );
  const filesList = createMemo(() => props.files);
  createEffect(
    () => ({ key: key(), files: filesList() }),
    ({ files }) => {
      let active = true;
      let decoded: Map<number, ImageBitmap> | undefined;
      setLoaded(undefined);
      setProblem("");
      void decodeSheet(props.sheet, files)
        .then((images) => {
          if (!active) {
            images.forEach((i) => i.close());
            return;
          }
          decoded = images;
          setLoaded(images);
        })
        .catch(() => {
          if (active) setProblem(t("lettering.error"));
        });
      return () => {
        active = false;
        decoded?.forEach((img) => img.close());
      };
    },
  );
  createEffect(
    () => ({ images: loaded(), sheet: props.sheet }),
    ({ images, sheet }) => {
      if (!images) return;
      const overflow = paintSheet(canvas, sheet, images);
      setProblem(
        overflow.length
          ? t("lettering.overflow") + " " + overflow.join(", ")
          : "",
      );
    },
  );
  return (
    <div class="min-w-0 space-y-2">
      <div class="relative mx-auto max-w-md rounded-sm border bg-white shadow-sm">
        <canvas
          aria-label={t("lettering.page")}
          ref={canvas}
          class={["block w-full", { invisible: !loaded() }]}
          width={paper.width}
          height={paper.height}
        />
        <For each={frames(props.sheet)}>
          {(r, i) => (
            <button
              type="button"
              aria-label={t("lettering.panel") + " " + (i() + 1)}
              aria-pressed={
                props.sheet.panels[i()].id === props.selected ? "true" : "false"
              }
              class="absolute hover:bg-indigo-400/10 aria-pressed:ring-2 aria-pressed:ring-indigo-500 aria-pressed:ring-offset-2"
              style={{
                left: (r.x / paper.width) * 100 + "%",
                top: (r.y / paper.height) * 100 + "%",
                width: (r.w / paper.width) * 100 + "%",
                height: (r.h / paper.height) * 100 + "%",
              }}
              onClick={() => props.select(props.sheet.panels[i()].id)}
            />
          )}
        </For>
      </div>
      <Show when={problem()}>
        <p role="alert" class="text-sm text-destructive">
          {problem()}
        </p>
      </Show>
    </div>
  );
}
