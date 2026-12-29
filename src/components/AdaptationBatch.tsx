import { createSignal, For, Show, onCleanup } from "solid-js";
import { generateText } from "ai";
import { getLanguageModel } from "@/lib/ai";
import { modelStore } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { creativeStore } from "@/lib/store/creative-store";
import { media, type Medium, type Project } from "@/lib/creative";
import {
  adaptationInput,
  adaptationIssue,
  localAdaptation,
  makeAdaptation,
  parseAdaptation,
  sourceText,
  type Adaptation,
  type AdaptationBatch as Batch,
} from "@/lib/adaptation";
import { useI18n } from "@/lib/i18n";
import { toastStore } from "@/lib/toast";

const field = "w-full min-w-0 rounded-lg border bg-background p-2 text-sm";
const stages = [1, 2, 3] as const;
const keys = ["concept", "outline", "script"] as const;
export default function AdaptationBatch(props: {
  project: Project;
  open: (id: string) => void;
}) {
  const { t, locale } = useI18n();
  const p = () => props.project;
  const sourceId = p().id;
  const label = (m: Medium) => t(`projects.${m}` as const);
  const stage = (m: Medium, i: 1 | 2 | 3) => t(`projects.${m}${i}` as const);
  const [running, setRunning] = createSignal<Medium>();
  const [saving, setSaving] = createSignal(false);
  const [errors, setErrors] = createSignal<Medium[]>([]);
  const [expanded, setExpanded] = createSignal(false);
  let controller: AbortController | undefined;
  onCleanup(() => controller?.abort());
  const batch = () => p().adaptations!;
  const selected = () =>
    batch().targets.filter((r) => r.selected && !r.created);
  const missing = () => selected().filter((r) => !r.script.trim());
  const busy = () => !!running() || saving();
  const save = (next: Batch) =>
    creativeStore.edit(sourceId, { adaptations: next });
  function start() {
    if (p().adaptations && !confirm(t("adapt.reset"))) return;
    setErrors([]);
    save({
      text: sourceText(p()),
      targets: media.map((kind) => ({
        kind,
        name: p().name + " · " + label(kind),
        selected: false,
        concept: "",
        outline: "",
        script: "",
      })),
    });
  }
  function patch(kind: Medium, delta: Partial<Adaptation>) {
    save({
      ...batch(),
      targets: batch().targets.map((r) =>
        r.kind === kind ? { ...r, ...delta } : r,
      ),
    });
  }
  function arrange() {
    const current = batch();
    setErrors([]);
    save({
      ...current,
      targets: current.targets.map((r) =>
        r.selected && !r.created && !r.script.trim()
          ? { ...r, ...localAdaptation(current.text, r, t("projects.next")) }
          : r,
      ),
    });
  }
  async function assist() {
    const request = new AbortController();
    controller = request;
    const source = p(),
      text = batch().text,
      language = locale(),
      targets = missing();
    setErrors([]);
    try {
      const model = getLanguageModel(modelStore.getDefaultFullModelId());
      if (!model) throw Error();
      for (const target of targets) {
        if (request.signal.aborted) break;
        setRunning(target.kind);
        try {
          const result = await generateText({
            model,
            abortSignal: request.signal,
            maxRetries: 0,
            ...adaptationInput(
              source,
              text,
              target,
              language,
              stages.map((i) => stage(target.kind, i)),
            ),
          });
          if (request.signal.aborted) break;
          const draft = parseAdaptation(result.text);
          patch(target.kind, {
            ...draft,
            concept: target.concept.trim() ? target.concept : draft.concept,
            outline: target.outline.trim() ? target.outline : draft.outline,
          });
        } catch {
          if (!request.signal.aborted)
            setErrors((prev) => [...prev, target.kind]);
        }
      }
    } catch {
      toastStore.error(t("projects.empty"));
    } finally {
      setRunning(undefined);
      controller = undefined;
    }
  }
  async function create() {
    const snapshot = batch();
    const targets = selected();
    setSaving(true);
    try {
      const children = targets.map((r) =>
        makeAdaptation(p(), snapshot.text, r, locale()),
      );
      if (!(await creativeStore.addAdaptations(children))) throw Error();
      const parent = creativeStore
        .items()
        .find((project) => project.id === sourceId);
      if (parent?.adaptations === snapshot) {
        save({
          ...snapshot,
          targets: snapshot.targets.map((r) => {
            const child = children.find((c) => c.kind === r.kind);
            return child ? { ...r, selected: false, created: child.id } : r;
          }),
        });
      }
      toastStore.success(
        t("adapt.created"),
        children.map((c) => c.name).join(" · "),
      );
    } catch {
      toastStore.error(t("projects.failed"));
    } finally {
      setSaving(false);
    }
  }
  return (
    <details
      class="min-w-0 rounded-xl border bg-muted/20 p-3"
      onToggle={(e) => setExpanded(e.currentTarget.open)}
    >
      <summary class="cursor-pointer font-medium text-sm">
        {t("adapt.title")}
      </summary>
      <Show when={expanded()}>
        <div class="mt-3 space-y-3 text-sm">
          <p class="text-xs leading-5 text-muted-foreground">
            {t("adapt.help")}
          </p>
          <Show
            when={p().adaptations}
            fallback={
              <Button size="sm" variant="outline" onClick={start}>
                {t("adapt.begin")}
              </Button>
            }
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <label for="adapt-source">{t("adapt.source")}</label>
              <button
                class="text-xs text-primary"
                disabled={busy()}
                onClick={start}
              >
                {t("adapt.restart")}
              </button>
            </div>
            <textarea
              id="adapt-source"
              rows={4}
              class={field}
              disabled={
                busy() || batch().targets.some((r) => !!r.script || !!r.created)
              }
              value={batch().text}
              onInput={(e) => save({ ...batch(), text: e.currentTarget.value })}
            />
            <div class="grid grid-cols-2 gap-2 md:grid-cols-4">
              <For each={media}>
                {(kind) => {
                  const row = () =>
                    batch().targets.find((r) => r.kind === kind)!;
                  return (
                    <Show
                      when={!row().created}
                      fallback={
                        <button
                          class="rounded-lg border border-primary/30 bg-primary/5 p-2 text-primary disabled:text-muted-foreground"
                          disabled={
                            !creativeStore
                              .items()
                              .some((item) => item.id === row().created)
                          }
                          onClick={() => props.open(row().created!)}
                        >
                          ✓ {label(kind)} ↗
                        </button>
                      }
                    >
                      <label class="flex items-center gap-2 rounded-lg border p-2 has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                        <input
                          type="checkbox"
                          disabled={busy()}
                          checked={row().selected}
                          onChange={(e) =>
                            patch(kind, { selected: e.currentTarget.checked })
                          }
                        />
                        {label(kind)}
                      </label>
                    </Show>
                  );
                }}
              </For>
            </div>
            <p class="text-xs leading-5 text-muted-foreground">
              {t("adapt.aiHelp")}
            </p>
            <div class="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={busy() || !missing().length || !batch().text.trim()}
                onClick={arrange}
              >
                {t("adapt.local")}
              </Button>
              <Show
                when={!running()}
                fallback={
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => controller?.abort()}
                  >
                    {t("adapt.stop")} · {label(running()!)}
                  </Button>
                }
              >
                <Button
                  size="sm"
                  disabled={busy() || !missing().length || !batch().text.trim()}
                  onClick={assist}
                >
                  {t("adapt.ai")} · {missing().length}
                </Button>
              </Show>
            </div>
            <For each={media}>
              {(kind) => {
                const row = () => batch().targets.find((r) => r.kind === kind)!;
                const issue = () => adaptationIssue(row());
                return (
                  <Show when={row().selected && !row().created}>
                    <details class="rounded-lg border bg-background p-3">
                      <summary class="cursor-pointer break-words font-medium">
                        {label(kind)} · {row().name}
                        <span class="ml-2 text-xs text-muted-foreground">
                          {issue()
                            ? t(`adapt.${issue()!}` as const)
                            : t("adapt.ready")}
                        </span>
                      </summary>
                      <div class="mt-2 space-y-2">
                        <Show
                          when={
                            kind === "game" ||
                            kind === "comic" ||
                            kind === "series"
                          }
                        >
                          <p class="text-xs text-muted-foreground">
                            {kind === "game"
                              ? t("projects.syntax")
                              : kind === "comic"
                                ? t("lettering.syntax")
                                : t("timeline.splitHint")}
                          </p>
                        </Show>
                        <input
                          class={field}
                          aria-label={label(kind) + " · " + t("projects.name")}
                          disabled={busy()}
                          value={row().name}
                          onInput={(e) =>
                            patch(kind, { name: e.currentTarget.value })
                          }
                        />
                        <For each={stages}>
                          {(i) => (
                            <label class="block text-xs">
                              {stage(kind, i)}
                              <textarea
                                class={field + " mt-1"}
                                rows={i === 3 ? 6 : 2}
                                disabled={busy()}
                                value={row()[keys[i - 1]]}
                                onInput={(e) =>
                                  patch(kind, {
                                    [keys[i - 1]]: e.currentTarget.value,
                                  })
                                }
                              />
                            </label>
                          )}
                        </For>
                        <Show when={row().script}>
                          <button
                            class="text-xs text-primary"
                            disabled={busy()}
                            onClick={() => {
                              if (confirm(t("adapt.clearConfirm")))
                                patch(kind, {
                                  script: "",
                                  outline: "",
                                  concept: "",
                                });
                            }}
                          >
                            {t("adapt.clear")}
                          </button>
                        </Show>
                      </div>
                    </details>
                    <Show when={errors().includes(kind) && !row().script}>
                      <p role="alert" class="text-xs text-destructive">
                        {label(kind)} · {t("adapt.error")}
                      </p>
                    </Show>
                  </Show>
                );
              }}
            </For>
            <Button
              size="sm"
              disabled={
                busy() ||
                !batch().text.trim() ||
                !selected().length ||
                selected().some((r) => adaptationIssue(r))
              }
              onClick={create}
            >
              {t("adapt.create")} · {selected().length}
            </Button>
          </Show>
        </div>
      </Show>
    </details>
  );
}
