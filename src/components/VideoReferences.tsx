import { For, Show } from "solid-js";
import type { ImageReference } from "@/lib/reference-assets";
import { useI18n } from "@/lib/i18n";
import AssetThumbnail from "./AssetThumbnail";

export default function VideoReferences(props: {
  files: File[];
  images: ImageReference[];
  onRemove?: (index: number) => void;
}) {
  const { t } = useI18n();
  return (
    <div class="space-y-2">
      <div class="grid gap-2 sm:grid-cols-2">
        <For each={props.images}>
          {(ref, i) => (
            <div class="flex items-center gap-2 rounded-lg border p-1.5 text-xs">
              <AssetThumbnail file={props.files[ref.asset]} />
              <div class="min-w-0 flex-1">
                <b class="break-all">
                  {"<Picture " + (i() + 1) + ">"} ·{" "}
                  {ref.kind === "composition"
                    ? t("resources.composition")
                    : t(`references.${ref.kind}` as const)}
                </b>
                <div class="truncate" title={ref.name}>
                  {ref.name}
                </div>
                <span class="block truncate text-muted-foreground">
                  {props.files[ref.asset]?.name ?? t("projects.frameMissing")}
                </span>
              </div>
              <Show when={props.onRemove && ref.kind !== "composition"}>
                <button
                  class="shrink-0 rounded-md px-2 py-1 text-primary hover:bg-muted"
                  onClick={() => props.onRemove?.(i())}
                >
                  {t("references.remove")}
                </button>
              </Show>
            </div>
          )}
        </For>
      </div>
      <Show
        when={
          !props.images.length ||
          props.images.length > 9 ||
          props.images.some((r) => !props.files[r.asset])
        }
      >
        <p class="text-xs text-destructive">{t("resources.invalid")}</p>
      </Show>
    </div>
  );
}
