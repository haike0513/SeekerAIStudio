import { createSignal, For, Show } from "solid-js";
import { referenceKinds, type ReferenceCard } from "@/lib/creative";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import AssetThumbnail from "./AssetThumbnail";
import { toastStore } from "@/lib/toast";
import { Input } from "@/components/ui/input";

export default function ProjectReferences(props: {
  cards: ReferenceCard[];
  files: File[];
  onChange: (cards: ReferenceCard[], files?: File[]) => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = createSignal(false);
  function update(index: number, patch: Partial<ReferenceCard>) {
    props.onChange(
      props.cards.map((card, i) =>
        i === index ? { ...card, ...patch } : card,
      ),
    );
  }
  return (
    <details
      class="rounded-xl border bg-muted/20 p-3 text-sm"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary class="cursor-pointer font-medium">
        {t("references.title")} ·{" "}
        {
          props.cards.filter(
            (c) => c.active && (c.notes.trim() || c.asset !== undefined),
          ).length
        }
        /{props.cards.length}
      </summary>
      <Show when={open()}>
        <p class="my-3 text-xs leading-5 text-muted-foreground">
          {t("references.hint")}
        </p>
        <For each={props.cards.map((_, i) => i)}>
          {(index) => {
            const card = () => props.cards[index];
            return (
              <div class="mb-3 space-y-2 border-t pt-3">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="text-xs font-medium">
                    {t(`references.${card().kind}` as const)}
                  </span>
                  <Input
                    class="min-w-28 flex-1"
                    aria-label={t("references.name")}
                    placeholder={t("references.name")}
                    value={card().name}
                    onInput={(e) =>
                      update(index, { name: e.currentTarget.value })
                    }
                  />
                  <label class="flex items-center gap-1">
                    <input
                      type="checkbox"
                      checked={card().active}
                      onChange={(e) =>
                        update(index, { active: e.currentTarget.checked })
                      }
                    />
                    {t("references.use")}
                  </label>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      if (
                        (!card().name &&
                          !card().notes &&
                          card().asset === undefined) ||
                        confirm(t("references.confirm"))
                      )
                        props.onChange(
                          props.cards.filter((_, i) => i !== index),
                        );
                    }}
                  >
                    {t("references.remove")}
                  </Button>
                </div>
                <div class="flex flex-wrap items-center gap-2">
                  <AssetThumbnail file={props.files[card()?.asset ?? -1]} />
                  <select
                    class="min-w-0 flex-1 basis-40 rounded-md border bg-background p-2"
                    aria-label={t("resources.reference") + " " + (index + 1)}
                    value={card().asset ?? ""}
                    onChange={(e) =>
                      update(index, {
                        asset:
                          e.currentTarget.value === ""
                            ? undefined
                            : Number(e.currentTarget.value),
                      })
                    }
                  >
                    <option value="">{t("resources.noImage")}</option>
                    <For each={props.files}>
                      {(file, i) => (
                        <Show when={file.type.startsWith("image/")}>
                          <option value={i()} selected={card()?.asset === i()}>
                            {i() + 1} · {file.name}
                          </option>
                        </Show>
                      )}
                    </For>
                  </select>
                  <label class="relative cursor-pointer rounded-md border bg-background px-3 py-2 focus-within:ring-2 focus-within:ring-primary">
                    {t("resources.upload")}
                    <input
                      type="file"
                      class="absolute inset-0 w-full cursor-pointer opacity-0"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => {
                        const file = e.currentTarget.files?.[0];
                        e.currentTarget.value = "";
                        if (!file) return;
                        if (
                          !file.size ||
                          !/\.(png|jpe?g|webp)$/i.test(file.name) ||
                          !["image/png", "image/jpeg", "image/webp"].includes(
                            file.type,
                          )
                        ) {
                          toastStore.error(
                            t("projects.failed"),
                            "PNG · JPEG · WebP",
                          );
                          return;
                        }
                        props.onChange(
                          props.cards.map((c, i) =>
                            i === index
                              ? { ...c, asset: props.files.length }
                              : c,
                          ),
                          [...props.files, file],
                        );
                      }}
                    />
                  </label>
                </div>
                <textarea
                  rows={2}
                  class="w-full rounded-md border bg-background p-2"
                  aria-label={t("references.notes")}
                  placeholder={t("references.notes")}
                  value={card().notes}
                  onInput={(e) =>
                    update(index, { notes: e.currentTarget.value })
                  }
                />
              </div>
            );
          }}
        </For>
        <div class="flex flex-wrap gap-2">
          <For each={referenceKinds}>
            {(kind) => (
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  props.onChange([
                    ...props.cards,
                    { kind, name: "", notes: "", active: true },
                  ])
                }
              >
                + {t(`references.${kind}` as const)}
              </Button>
            )}
          </For>
        </div>
      </Show>
    </details>
  );
}
