import { createMemo, createSignal, For, Show } from "solid-js";
import { useI18n } from "@/lib/i18n";
import type { Project, ReferenceCard } from "@/lib/creative";
import { creativeStore } from "@/lib/store/creative-store";
import { copyResources } from "@/lib/reference-assets";
import { Button } from "@/components/ui/button";
import AssetThumbnail from "./AssetThumbnail";

export default function ProjectResources(props: { project: Project }) {
  const { t, locale } = useI18n();
  const formatSize = createMemo(
    () =>
      new Intl.NumberFormat(locale(), {
        style: "unit",
        unit: "megabyte",
        maximumSignificantDigits: 3,
      }),
  );
  const sources = createMemo(() =>
    creativeStore
      .items()
      .filter(
        (p) =>
          p.id !== props.project.id && (p.files.length || p.references?.length),
      ),
  );
  const [sourceId, setSourceId] = createSignal("");
  const source = createMemo(() => sources().find((p) => p.id === sourceId()));
  const [files, setFiles] = createSignal<File[]>([]);
  const [cards, setCards] = createSignal<ReferenceCard[]>([]);
  const [notice, setNotice] = createSignal("");
  const [open, setOpen] = createSignal(false);
  function reset() {
    setFiles([]);
    setCards([]);
    setNotice("");
  }
  function copy() {
    const from = source(),
      p = props.project;
    if (!from) return;
    const result = copyResources(p, from, files(), cards());
    const count = result.files.length - p.files.length;
    const refs = result.references.length - (p.references?.length ?? 0);
    if (count || refs) creativeStore.edit(p.id, result);
    reset();
    setNotice(
      t("resources.copied") +
        " · " +
        t("resources.cards") +
        " " +
        refs +
        " · " +
        t("resources.files") +
        " " +
        count,
    );
  }
  return (
    <Show when={sources().length}>
      <details
        class="rounded-xl border bg-muted/20 p-3 text-sm"
        onToggle={(e) => setOpen(e.currentTarget.open)}
      >
        <summary class="cursor-pointer font-medium">
          {t("resources.title")}
        </summary>
        <Show when={open()}>
          <p class="my-3 text-xs text-muted-foreground">
            {t("resources.help")}
          </p>
          <select
            aria-label={t("resources.source")}
            class="w-full rounded-lg border bg-background p-2"
            value={sourceId()}
            onChange={(e) => {
              reset();
              setSourceId(e.currentTarget.value);
            }}
          >
            <option value="">{t("resources.source")}</option>
            <For each={sources()}>
              {(p) => (
                <option value={p.id} selected={p.id === sourceId()}>
                  {t(`projects.${p.kind}` as const)} · {p.name}
                </option>
              )}
            </For>
          </select>
          <Show when={source()}>
            <div class="my-3 grid max-h-80 gap-2 overflow-auto sm:grid-cols-2">
              <For each={source()?.references}>
                {(card) => (
                  <label class="flex items-center gap-2 rounded-lg border p-2 has-checked:bg-primary/10">
                    <input
                      type="checkbox"
                      checked={cards().includes(card)}
                      onChange={(e) =>
                        setCards(
                          e.currentTarget.checked
                            ? [...cards(), card]
                            : cards().filter((c) => c !== card),
                        )
                      }
                    />
                    <AssetThumbnail file={source()?.files[card.asset ?? -1]} />
                    <span class="min-w-0 break-all">
                      <b>
                        {t(`references.${card.kind}` as const)} · {card.name}
                      </b>
                      <span class="line-clamp-2 text-xs text-muted-foreground">
                        {card.notes}
                      </span>
                    </span>
                  </label>
                )}
              </For>
              <For each={source()?.files}>
                {(file) => (
                  <label class="flex items-center gap-2 rounded-lg border p-2 has-checked:bg-primary/10">
                    <input
                      type="checkbox"
                      checked={files().includes(file)}
                      onChange={(e) =>
                        setFiles(
                          e.currentTarget.checked
                            ? [...files(), file]
                            : files().filter((f) => f !== file),
                        )
                      }
                    />
                    <AssetThumbnail file={file} />
                    <span class="min-w-0 break-all">
                      {file.name}
                      <small class="block text-muted-foreground">
                        {file.type} · {formatSize().format(file.size / 1000000)}
                      </small>
                    </span>
                  </label>
                )}
              </For>
            </div>
            <Button
              disabled={!files().length && !cards().length}
              onClick={copy}
            >
              {t("resources.copy")} · {files().length + cards().length}
            </Button>
            <p role="status" class="mt-1 text-xs">
              {notice()}
            </p>
          </Show>
        </Show>
      </details>
    </Show>
  );
}
