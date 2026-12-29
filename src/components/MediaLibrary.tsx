import { createMemo, createSignal, For, onCleanup, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { useNavigate } from "@solidjs/router";
import {
  BookText,
  BookOpen,
  Film,
  Gamepad2,
  Image,
  Music,
  PanelsTopLeft,
  Plus,
  Tv,
} from "@lucide/solid";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n";
import { newProject, type Medium, type Project } from "@/lib/creative";
import { onMount } from "@/lib/solid-compat";
import { creativeStore } from "@/lib/store/creative-store";
import { toastStore } from "@/lib/toast";
import { schedule, timecode } from "@/lib/timeline";

const icons = {
  image: Image,
  novel: BookText,
  ebook: BookOpen,
  film: Film,
  series: Tv,
  game: Gamepad2,
  music: Music,
  comic: PanelsTopLeft,
};

interface Props {
  kinds: Medium[];
  children?: JSX.Element;
}

export default function MediaLibrary(props: Props) {
  const navigate = useNavigate();
  const { t } = useI18n();
  const [ready, setReady] = createSignal(false);
  const [name, setName] = createSignal("");
  const [kind, setKind] = createSignal(props.kinds[0]);
  const [saving, setSaving] = createSignal(false);
  const items = createMemo(() =>
    creativeStore.items().filter((p) => props.kinds.includes(p.kind)),
  );
  const label = (type: Medium) => t(`projects.${type}` as const);
  onMount(() => {
    creativeStore
      .load()
      .then(() => setReady(true))
      .catch(() => toastStore.error(t("projects.failed")));
  });
  function open(project: Project) {
    sessionStorage.setItem("creative-id", project.id);
    navigate("/projects");
  }
  async function create() {
    if (!ready() || !name().trim() || saving()) return;
    setSaving(true);
    const p = newProject(kind(), name());
    const saved = await creativeStore.save(p);
    setSaving(false);
    if (!saved) toastStore.error(t("projects.failed"));
    open(p);
  }
  return (
    <section class="space-y-5 pt-7 sm:pt-0">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 class="text-2xl font-semibold tracking-tight">
          {props.kinds.map(label).join(" · ")} · {t("projects.title")}
        </h2>
        <button
          class="text-sm text-primary hover:underline"
          onClick={() => navigate("/projects")}
        >
          {t("library.all")}
        </button>
      </div>
      <form
        class="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4"
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <Show when={props.kinds.length > 1}>
          <div class="flex rounded-lg bg-muted p-1">
            <For each={props.kinds}>
              {(type) => (
                <button
                  type="button"
                  class="rounded-md px-3 py-1.5 text-sm aria-pressed:bg-background aria-pressed:text-primary aria-pressed:shadow-sm"
                  aria-pressed={kind() === type ? "true" : "false"}
                  onClick={() => setKind(type)}
                >
                  {label(type)}
                </button>
              )}
            </For>
          </div>
        </Show>
        <Input
          class="min-w-32 flex-1"
          required
          maxlength={100}
          placeholder={t("projects.name")}
          aria-label={t("projects.name")}
          value={name()}
          onInput={(e) => setName(e.currentTarget.value)}
        />
        <Button type="submit" disabled={!ready() || !name().trim() || saving()}>
          <Plus size={16} />
          {t("projects.new")}
        </Button>
      </form>
      <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <For each={items()}>
          {(p) => {
            const Icon = icons[p.kind];
            const image = p.files.find((f) => f.type.startsWith("image/"));
            const cover = image && URL.createObjectURL(image);
            onCleanup(() => {
              if (cover) URL.revokeObjectURL(cover);
            });
            const duration = p.timeline?.episodes.reduce(
              (sum, e) => sum + schedule(e.clips, p.kind !== "music").duration,
              0,
            );
            return (
              <button
                onClick={() => open(p)}
                class="overflow-hidden rounded-xl border bg-card text-left shadow-sm transition-colors hover:border-primary"
              >
                <div class="flex h-32 items-center justify-center bg-linear-to-br from-primary/15 to-transparent text-primary">
                  <Show when={cover} fallback={<Icon size={36} />}>
                    <img class="size-full object-cover" alt="" src={cover} />
                  </Show>
                </div>
                <div class="space-y-2 p-4">
                  <h3 class="truncate font-semibold">
                    {p.name || label(p.kind)}
                  </h3>
                  <p class="line-clamp-2 text-sm text-muted-foreground">
                    {p.drafts[0] ||
                      t(p.step === 4 ? "projects.finish" : "projects.brief")}
                  </p>
                  <div class="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span class="text-primary">{label(p.kind)}</span>
                    <span>
                      {t("timeline.asset")} · {p.files.length}
                    </span>
                    <Show when={p.kind === "series" && p.timeline}>
                      <span>
                        {t("timeline.episode")} · {p.timeline?.episodes.length}
                      </span>
                    </Show>
                    <Show when={duration}>
                      <span class="font-mono">
                        {timecode(duration ?? 0).split(",")[0]}
                      </span>
                    </Show>
                  </div>
                </div>
              </button>
            );
          }}
        </For>
      </div>
      <Show when={ready() && !items().length}>
        <p class="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          {t("library.empty")}
        </p>
      </Show>
      {props.children}
    </section>
  );
}
