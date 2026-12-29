import { createMemo, createSignal, For, Show, onCleanup } from "solid-js";
import { Button } from "@/components/ui/button";
import { creativeStore } from "@/lib/store/creative-store";
import type { Project } from "@/lib/creative";
import { deliveryBundle, deliveryFormat } from "@/lib/delivery";
import { download } from "@/lib/project-export";
import { useI18n } from "@/lib/i18n";
import { toastStore } from "@/lib/toast";

export default function BatchDelivery(props: { current?: Project }) {
  const { t, locale } = useI18n();
  const [expanded, setExpanded] = createSignal(false);
  const [selected, setSelected] = createSignal<string[]>([]);
  const [sources, setSources] = createSignal(false);
  const [stems, setStems] = createSignal(false);
  const [warnings, setWarnings] = createSignal<string[]>([]);
  const [running, setRunning] = createSignal<AbortController>();
  const [status, setStatus] = createSignal("");
  const [failed, setFailed] = createSignal<string[]>([]);
  const ready = createMemo(() =>
    expanded()
      ? creativeStore
          .items()
          .filter(
            (p) =>
              !creativeStore.submitting().includes(p.id) && deliveryFormat(p),
          )
      : [],
  );
  const chosen = () => ready().filter((p) => selected().includes(p.id));
  function choose(linked: boolean) {
    const ids = new Set(
      props.current?.adaptations?.targets.map((t) => t.created),
    );
    setSelected(
      ready()
        .filter((p) => !linked || ids.has(p.id))
        .map((p) => p.id),
    );
  }
  onCleanup(() => running()?.abort());
  async function pack() {
    const projects = chosen();
    if (running() || !projects.length) return;
    const task = new AbortController();
    setRunning(task);
    setFailed([]);
    setWarnings([]);
    try {
      const { blob, count, failed } = await deliveryBundle(projects, {
        language: locale(),
        source: sources(),
        stems: stems(),
        onStemError: (name) => setWarnings((prev) => [...prev, name]),
        restart: t("projects.restart"),
        signal: task.signal,
        progress: (name, n) =>
          setStatus(name + " · " + Math.round(100 * n) + "%"),
      });
      setFailed(failed);
      if (blob) {
        download(blob, t("delivery.title") + ".zip");
        toastStore.success(t("delivery.saved") + " · " + count);
      }
    } catch {
      if (!task.signal.aborted) toastStore.error(t("projects.failed"));
    } finally {
      setStatus("");
      setRunning(undefined);
    }
  }
  const small = "text-xs text-primary disabled:opacity-50";
  return (
    <details
      class="mt-4 border-t pt-3"
      onToggle={(e) => setExpanded(e.currentTarget.open)}
    >
      <summary class="cursor-pointer font-medium">
        {t("delivery.title")}{" "}
        <span class="text-xs text-muted-foreground">{status()}</span>
      </summary>
      <Show when={expanded()}>
        <p class="my-2 text-xs leading-5 text-muted-foreground">
          {t("delivery.help")}
        </p>
        <Show when={ready().length} fallback={<p>{t("delivery.empty")}</p>}>
          <div class="flex flex-wrap gap-3 py-2">
            <button
              class={small}
              disabled={!!running()}
              onClick={() => choose(false)}
            >
              {t("delivery.all")}
            </button>
            <Show
              when={props.current?.adaptations?.targets.some((t) => t.created)}
            >
              <button
                class={small}
                disabled={!!running()}
                onClick={() => choose(true)}
              >
                {t("production.linked")}
              </button>
            </Show>
            <button
              class={small}
              disabled={!!running()}
              onClick={() => setSelected([])}
            >
              {t("production.none")}
            </button>
          </div>
          <div class="grid max-h-72 gap-2 overflow-auto sm:grid-cols-2">
            <For each={ready()}>
              {(p) => {
                const format = () => deliveryFormat(p);
                return (
                  <label class="flex min-w-0 items-center gap-2 rounded-lg border p-2 has-[:checked]:border-primary">
                    <input
                      type="checkbox"
                      disabled={!!running()}
                      checked={selected().includes(p.id)}
                      onChange={(e) =>
                        setSelected(
                          e.currentTarget.checked
                            ? [...selected(), p.id]
                            : selected().filter((id) => id !== p.id),
                        )
                      }
                    />
                    <span class="truncate" title={p.name}>
                      {p.name}
                    </span>
                    <span class="ml-auto shrink-0 text-xs text-muted-foreground">
                      {format() === "images"
                        ? t("projects.image")
                        : format() === "tracks"
                          ? t("delivery.tracks")
                          : format()}
                    </span>
                  </label>
                );
              }}
            </For>
          </div>
          <div class="mt-3 flex flex-wrap items-center gap-3">
            <label class="flex items-center gap-2">
              <input
                type="checkbox"
                checked={sources()}
                disabled={!!running()}
                onChange={(e) => setSources(e.currentTarget.checked)}
              />
              {t("delivery.source")}
            </label>
            <Show
              when={chosen().some(
                (p) =>
                  p.timeline && ["film", "series", "music"].includes(p.kind),
              )}
            >
              <label class="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={stems()}
                  disabled={!!running()}
                  onChange={(e) => setStems(e.currentTarget.checked)}
                />
                {t("score.include")}
              </label>
            </Show>
            <Show
              when={!running()}
              fallback={
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => running()?.abort()}
                >
                  {t("projects.cancel")}
                </Button>
              }
            >
              <Button size="sm" disabled={!chosen().length} onClick={pack}>
                {t("delivery.pack")} · {chosen().length}
              </Button>
            </Show>
          </div>
        </Show>
        <Show when={warnings().length}>
          <p role="alert" class="mt-2 break-all text-destructive">
            {t("score.incomplete")} · {warnings().join("、")}
          </p>
        </Show>
        <Show when={failed().length}>
          <p role="alert" class="mt-2 break-all text-destructive">
            {t("delivery.failed")} · {failed().join("、")}
          </p>
        </Show>
      </Show>
    </details>
  );
}
