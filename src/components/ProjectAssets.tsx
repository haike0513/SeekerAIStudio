import { For, Show, createSignal, onCleanup } from "solid-js";
import {
  fetchComfyUIImageDataUrl,
  getComfyUIHistory,
  toolStore,
} from "@/lib/tools";
import { listOutputs, type ComfyAsset } from "@/lib/comfy-assets";
import { ArrowDown, ArrowUp, Trash2 } from "@lucide/solid";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { galleryStore } from "@/lib/store/gallery-store";
import { toastStore } from "@/lib/toast";
import { reorder } from "@/lib/creative";
import { classifyWebM } from "@/lib/timeline-player";

interface Props {
  projectId: string;
  files: File[];
  onChange: (files: File[]) => void;
}

export default function ProjectAssets(props: Props) {
  const { t } = useI18n();
  let active = true;
  const controller = new AbortController();
  onCleanup(() => {
    active = false;
    controller.abort();
  });
  const add = async (files: File[]) => {
    const projectId = props.projectId;
    const classified = await Promise.all(
      files.map((f) => classifyWebM(f, controller.signal)),
    );
    if (!active || projectId !== props.projectId) return;
    const accepted = classified.filter(
      (f) => /^(image|audio|video)\//.test(f.type) && f.size,
    );
    if (accepted.length !== files.length)
      toastStore.error(t("projects.failed"));
    if (accepted.length) props.onChange([...props.files, ...accepted]);
  };
  const [outputs, setOutputs] = createSignal<ComfyAsset[]>([]);
  const [loading, setLoading] = createSignal(false);
  async function refresh() {
    setLoading(true);
    try {
      const list = listOutputs(
        await getComfyUIHistory(toolStore.state.comfyui.baseUrl),
      );
      setOutputs(list);
      if (!list.length) toastStore.info(t("projects.noOutputs"));
    } catch {
      toastStore.error(t("projects.engine"));
    } finally {
      setLoading(false);
    }
  }
  async function fromGallery(source: string | ComfyAsset) {
    const id = props.projectId;
    setLoading(true);
    try {
      const url =
        typeof source === "string"
          ? source
          : await fetchComfyUIImageDataUrl(
              toolStore.state.comfyui.baseUrl,
              source.filename,
              source.subfolder,
            );
      const response = await fetch(url);
      if (!response.ok) throw Error();
      const blob = await response.blob();
      if (active && id === props.projectId)
        add([
          new File(
            [blob],
            typeof source === "string"
              ? "studio." + blob.type.split("/")[1]
              : source.filename,
            {
              type: blob.type,
            },
          ),
        ]);
    } catch {
      toastStore.error(t("projects.failed"));
    } finally {
      setLoading(false);
    }
  }
  return (
    <section class="space-y-4">
      <label class="block cursor-pointer rounded-xl border border-dashed border-primary/50 bg-primary/5 p-5 text-center text-sm text-primary focus-within:ring-2">
        {t("projects.upload")}
        <input
          class="sr-only"
          type="file"
          multiple
          accept="image/*,video/*,audio/*"
          onChange={(e) => {
            add(Array.from(e.currentTarget.files ?? []));
            e.currentTarget.value = "";
          }}
        />
      </label>
      <Show when={toolStore.state.comfyui.enabled}>
        <button
          class="text-sm font-medium text-primary disabled:opacity-50"
          disabled={loading()}
          onClick={refresh}
        >
          {t("projects.comfy")}
          {loading() && " …"}
        </button>
        <Show when={outputs().length}>
          <div class="max-h-48 overflow-y-auto rounded-lg border">
            <For each={outputs()}>
              {(item) => (
                <button
                  class="block w-full truncate px-3 py-2 text-left text-sm hover:bg-muted"
                  disabled={loading()}
                  onClick={() => fromGallery(item)}
                >
                  + {item.subfolder && item.subfolder + "/"}
                  {item.filename}
                </button>
              )}
            </For>
          </div>
        </Show>
      </Show>
      <Show when={galleryStore.items.length}>
        <details>
          <summary class="cursor-pointer text-sm">
            {t("projects.gallery")}
          </summary>
          <div class="mt-3 flex flex-wrap gap-2">
            <For each={galleryStore.items}>
              {(art) => (
                <button onClick={() => fromGallery(art.imageUrl)}>
                  <img
                    loading="lazy"
                    class="size-20 rounded-lg object-cover"
                    src={art.imageUrl}
                    alt={art.title}
                  />
                </button>
              )}
            </For>
          </div>
        </details>
      </Show>
      <For each={props.files}>
        {(file) => {
          const url = URL.createObjectURL(file);
          onCleanup(() => URL.revokeObjectURL(url));
          const index = () => props.files.indexOf(file);
          return (
            <div class="flex flex-wrap items-center gap-3 rounded-lg border p-3">
              <Show when={file.type.startsWith("image/")}>
                <img
                  class="max-h-32 max-w-full rounded"
                  src={url}
                  alt={file.name}
                />
              </Show>
              <Show when={file.type.startsWith("video/")}>
                <video
                  class="max-h-40 max-w-full"
                  controls
                  preload="metadata"
                  src={url}
                />
              </Show>
              <Show when={file.type.startsWith("audio/")}>
                <audio
                  class="max-w-full"
                  controls
                  preload="metadata"
                  src={url}
                />
              </Show>
              <a
                href={url}
                download={file.name}
                class="min-w-20 flex-1 truncate text-sm text-primary underline underline-offset-4"
              >
                {index() + 1}. {file.name}
              </a>
              <div class="flex gap-1">
                <Button
                  disabled={index() === 0}
                  aria-label={t("projects.up")}
                  onClick={() =>
                    props.onChange(reorder(props.files, index(), -1))
                  }
                >
                  <ArrowUp size={15} />
                </Button>
                <Button
                  disabled={index() === props.files.length - 1}
                  aria-label={t("projects.down")}
                  onClick={() =>
                    props.onChange(reorder(props.files, index(), 1))
                  }
                >
                  <ArrowDown size={15} />
                </Button>
                <Button
                  aria-label={t("projects.remove")}
                  onClick={() =>
                    props.onChange(props.files.filter((f) => f !== file))
                  }
                >
                  <Trash2 size={15} />
                </Button>
              </div>
            </div>
          );
        }}
      </For>
    </section>
  );
}
