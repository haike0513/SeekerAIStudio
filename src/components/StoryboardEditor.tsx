import {
  createEffect,
  createMemo,
  createSignal,
  For,
  Show,
  onCleanup,
} from "solid-js";
import { generateText } from "ai";
import { Button } from "@/components/ui/button";
import { getLanguageModel } from "@/lib/ai";
import { modelStore } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { creativeStore } from "@/lib/store/creative-store";
import { activeReferences, reorder, type Project } from "@/lib/creative";
import { activeEpisode, changeEpisode, makeClip } from "@/lib/timeline";
import { planPictures } from "@/lib/picture-plan";
import {
  boardContext,
  boardInstructions,
  createBoardShot,
  insertShot,
  parseBoard,
  referenceKey,
  scriptBoard,
  type BoardShot,
} from "@/lib/storyboard";

const field = "min-w-0 rounded-lg border bg-background p-2 text-sm";
const small = field + " hover:bg-muted disabled:opacity-50";
const controls = "flex flex-wrap items-center gap-2";

export default function StoryboardEditor(props: { project: Project }) {
  const { t, locale } = useI18n();
  const p = () => props.project;
  const ep = () => activeEpisode(p().timeline!);
  const board = () => ep().board ?? [];
  const [open, setOpen] = createSignal(false);
  const [count, setCount] = createSignal(6);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const [proposal, setProposal] = createSignal<{
    source: string;
    shots: BoardShot[];
  }>();
  const cards = createMemo(() =>
    activeReferences(p()).filter((c) => c.kind !== "style"),
  );
  const assigned = createMemo(
    () =>
      new Map(
        ep()
          .clips.filter((c) => c.boardId)
          .map((c) => [c.boardId, c]),
      ),
  );
  const images = createMemo(() =>
    p().files.flatMap((f, i) => (f.type.startsWith("image/") ? [i] : [])),
  );
  const context = () => boardContext(p(), ep(), count());
  const stale = () => proposal()?.source !== JSON.stringify(context());
  let request: AbortController | undefined;
  onCleanup(() => request?.abort());
  function save(next: BoardShot[]) {
    creativeStore.edit(p().id, {
      timeline: changeEpisode(p().timeline!, ep().id, { board: next }),
    });
  }
  function patch(id: string, change: Partial<BoardShot>) {
    save(board().map((s) => (s.id === id ? { ...s, ...change } : s)));
  }
  function accept(append: boolean) {
    const candidate = proposal();
    if (!candidate || stale()) return;
    if (!append && board().length && !confirm(t("board.replace"))) return;
    save(append ? [...board(), ...candidate.shots] : candidate.shots);
    setProposal(undefined);
  }
  function cancel() {
    request?.abort();
    setBusy(false);
    setProposal(undefined);
    setError("");
  }
  async function assist() {
    cancel();
    const controller = new AbortController();
    request = controller;
    setBusy(true);
    const input = context();
    try {
      const model = getLanguageModel(modelStore.getDefaultFullModelId());
      if (!model) throw Error(t("projects.empty"));
      const result = await generateText({
        model,
        instructions: boardInstructions(locale()),
        prompt: JSON.stringify(input),
        abortSignal: controller.signal,
      });
      if (controller.signal.aborted) return;
      try {
        setProposal({
          source: JSON.stringify(input),
          shots: parseBoard(
            result.text.replace(/<think>[\s\S]*?<\/think>/g, ""),
            input,
          ),
        });
      } catch {
        setError(t("board.invalid"));
      }
    } catch (e) {
      if (!controller.signal.aborted) setError(String(e));
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  function assign(id: string, index: number) {
    const file = p().files[index];
    if (!file?.type.startsWith("image/")) return;
    const clips = insertShot(
      p(),
      ep(),
      id,
      makeClip(index, file, null),
      crypto.getRandomValues(new Uint32Array(1))[0],
    );
    if (clips)
      creativeStore.edit(p().id, {
        timeline: changeEpisode(p().timeline!, ep().id, { clips }),
      });
  }
  function send() {
    const plan = planPictures(p());
    if (!plan.rows.length) {
      setError(t("board.none"));
      return;
    }
    if (p().picturePlan?.rows.length && !confirm(t("pictures.confirm"))) return;
    setError("");
    creativeStore.edit(p().id, { picturePlan: plan });
    const panel = document.getElementById("project-picture-batch");
    if (panel instanceof HTMLDetailsElement) {
      panel.open = true;
      panel.scrollIntoView({ block: "start" });
    }
  }
  return (
    <details
      id="project-storyboard"
      class="space-y-3 rounded-xl border bg-background/70 p-4 text-sm"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary class="cursor-pointer font-semibold">
        {t("board.title")} · {ep().title} · {board().length}
      </summary>
      <Show when={open()}>
        <p class="text-xs leading-5 text-muted-foreground">{t("board.help")}</p>
        <div class={controls}>
          <label>
            {t("board.count")}{" "}
            <input
              class={field + " w-16"}
              type="number"
              min={1}
              max={24}
              value={count()}
              onInput={(e) => setCount(e.currentTarget.valueAsNumber)}
            />
          </label>
          <Button
            disabled={
              busy() ||
              !ep().script.trim() ||
              !Number.isInteger(count()) ||
              count() < 1 ||
              count() > 24
            }
            onClick={assist}
          >
            {t(busy() ? "projects.running" : "board.ai")}
          </Button>
          <button
            class={small}
            disabled={busy() || !ep().script.trim()}
            onClick={() => {
              setError("");
              const shots = scriptBoard(p(), ep().script);
              if (shots.length)
                setProposal({ shots, source: JSON.stringify(context()) });
              else setError(t("board.empty"));
            }}
          >
            {t("board.lines")}
          </button>
          <Show when={busy() || proposal()}>
            <button class={small} onClick={cancel}>
              {t("projects.cancel")}
            </button>
          </Show>
        </div>
        <Show when={!ep().script.trim()}>
          <p class="text-muted-foreground">{t("board.empty")}</p>
        </Show>
        <Show when={proposal()}>
          <section class="space-y-2 rounded-xl border border-primary/30 bg-primary/5 p-3">
            <strong>
              {t("board.preview")} · {proposal()?.shots.length}
            </strong>
            <div class="max-h-64 space-y-2 overflow-auto">
              <For each={proposal()?.shots}>
                {(s, i) => (
                  <div class="space-y-1 break-words border-t py-2">
                    <p>
                      <b>
                        {i() + 1} · {s.seconds} {t("timeline.seconds")}
                      </b>
                      　{s.still}
                    </p>
                    <p class="text-muted-foreground">{s.motion}</p>
                    <p>{s.caption}</p>
                    <p class="text-xs text-primary">
                      {cards()
                        .filter((c) => s.refs.includes(referenceKey(c)))
                        .map((c) => c.name || c.notes)
                        .join(" · ")}
                    </p>
                  </div>
                )}
              </For>
            </div>
            <Show when={stale()}>
              <p role="alert">{t("board.stale")}</p>
            </Show>
            <div class={controls}>
              <Button disabled={stale()} onClick={() => accept(false)}>
                {t("board.apply")}
              </Button>
              <Show when={board().length}>
                <button
                  class={small}
                  disabled={stale()}
                  onClick={() => accept(true)}
                >
                  {t("board.append")}
                </button>
              </Show>
            </div>
          </section>
        </Show>
        <Show when={error()}>
          <p role="alert" class="break-words text-destructive">
            {error()}
          </p>
        </Show>
        <div class={controls}>
          <button
            class={small}
            onClick={() => save([...board(), createBoardShot(p())])}
          >
            {t("board.add")}
          </button>
          <Show when={board().length}>
            <span class="text-xs text-muted-foreground">
              {board().reduce((total, s) => total + s.seconds, 0)}{" "}
              {t("timeline.seconds")}
            </span>
            <Button
              class="ml-auto"
              variant="outline"
              disabled={creativeStore.submitting().includes(p().id)}
              onClick={send}
            >
              {t("board.send")}
            </Button>
          </Show>
        </div>
        <div class="max-h-[34rem] space-y-3 overflow-auto">
          <For each={board().map((s) => s.id)}>
            {(id, i) => {
              const shot = () => board()[i()];
              const label = (text: string) => text + " " + (i() + 1);
              const locked = () => assigned().has(id);
              const placed = () => assigned().get(id);
              const [preview, setPreview] = createSignal("");
              createEffect(
                () => p().files[placed()?.asset ?? -1],
                (file) => {
                  if (!file) {
                    setPreview("");
                    return;
                  }
                  const url = URL.createObjectURL(file);
                  setPreview(url);
                  return () => URL.revokeObjectURL(url);
                },
              );
              return (
                <Show when={shot()}>
                  <div class="space-y-2 rounded-xl border bg-background p-3">
                    <div class={controls}>
                      <strong>
                        {t("board.shot")} {i() + 1}
                      </strong>
                      <Show
                        when={locked()}
                        fallback={
                          <>
                            <label>
                              {t("projects.seconds")}{" "}
                              <input
                                class={field + " w-16"}
                                type="number"
                                min={4}
                                max={15}
                                value={shot().seconds}
                                onChange={(e) => {
                                  if (
                                    e.currentTarget.validity.valid &&
                                    Number.isInteger(
                                      e.currentTarget.valueAsNumber,
                                    )
                                  )
                                    patch(id, {
                                      seconds: e.currentTarget.valueAsNumber,
                                    });
                                  else
                                    e.currentTarget.value = String(
                                      shot().seconds,
                                    );
                                }}
                              />
                            </label>
                            <button
                              class={small}
                              disabled={
                                !i() || assigned().has(board()[i() - 1]?.id)
                              }
                              onClick={() => save(reorder(board(), i(), -1))}
                            >
                              {t("board.up")}
                            </button>
                            <button
                              class={small}
                              disabled={
                                i() === board().length - 1 ||
                                assigned().has(board()[i() + 1]?.id)
                              }
                              onClick={() => save(reorder(board(), i(), 1))}
                            >
                              {t("board.down")}
                            </button>
                            <button
                              class={small}
                              onClick={() => {
                                if (confirm(t("board.confirm")))
                                  save(board().filter((s) => s.id !== id));
                              }}
                            >
                              {t("board.remove")}
                            </button>
                          </>
                        }
                      >
                        <span class="text-xs text-primary">
                          {t("board.placed")}
                        </span>
                      </Show>
                    </div>
                    <Show
                      when={!locked()}
                      fallback={
                        <div class="flex flex-wrap items-start gap-3">
                          <Show when={preview()}>
                            <Show
                              when={p().files[
                                placed()?.asset ?? -1
                              ]?.type.startsWith("image/")}
                              fallback={
                                <video
                                  src={preview()}
                                  preload="metadata"
                                  controls
                                  class="w-48 max-w-full rounded-md"
                                />
                              }
                            >
                              <img
                                src={preview()}
                                alt={shot().still}
                                loading="lazy"
                                class="w-48 max-w-full rounded-md"
                              />
                            </Show>
                          </Show>
                          <div class="min-w-0 flex-1 basis-44 space-y-1 break-words">
                            <b>
                              {placed()?.duration} {t("timeline.seconds")}
                            </b>
                            <p>{shot().still}</p>
                            <p class="text-muted-foreground">
                              {placed()?.motion?.prompt}
                            </p>
                            <p class="whitespace-pre-wrap">
                              {placed()?.caption}
                            </p>
                          </div>
                        </div>
                      }
                    >
                      <div class="grid gap-2 sm:grid-cols-2">
                        <label>
                          {t("board.still")}
                          <textarea
                            class={field + " block w-full"}
                            rows={3}
                            aria-label={label(t("board.still"))}
                            value={shot().still}
                            onInput={(e) =>
                              patch(id, { still: e.currentTarget.value })
                            }
                          />
                        </label>
                        <label>
                          {t("board.motion")}
                          <textarea
                            class={field + " block w-full"}
                            rows={3}
                            aria-label={label(t("board.motion"))}
                            value={shot().motion}
                            onInput={(e) =>
                              patch(id, { motion: e.currentTarget.value })
                            }
                          />
                        </label>
                      </div>
                      <label class="block">
                        {t("board.caption")}
                        <textarea
                          class={field + " block w-full"}
                          rows={2}
                          aria-label={label(t("board.caption"))}
                          value={shot().caption}
                          onInput={(e) =>
                            patch(id, { caption: e.currentTarget.value })
                          }
                        />
                      </label>
                      <div class={controls}>
                        <For each={cards()}>
                          {(card) => {
                            const key = referenceKey(card);
                            return (
                              <label class="flex items-center gap-1 break-all">
                                <input
                                  type="checkbox"
                                  checked={shot().refs.includes(key)}
                                  onChange={(e) =>
                                    patch(id, {
                                      refs: e.currentTarget.checked
                                        ? [...shot().refs, key]
                                        : shot().refs.filter((k) => k !== key),
                                    })
                                  }
                                />
                                {card.name || card.notes}
                              </label>
                            );
                          }}
                        </For>
                      </div>
                      <Show when={images().length}>
                        <select
                          class={field + " w-full"}
                          aria-label={label(t("board.bind"))}
                          onChange={(e) => {
                            if (e.currentTarget.value !== "")
                              assign(id, Number(e.currentTarget.value));
                          }}
                        >
                          <option value="">{t("board.bind")}</option>
                          <For each={images()}>
                            {(idx) => (
                              <option value={idx}>
                                {idx + 1} · {p().files[idx]?.name}
                              </option>
                            )}
                          </For>
                        </select>
                      </Show>
                    </Show>
                  </div>
                </Show>
              );
            }}
          </For>
        </div>
      </Show>
    </details>
  );
}
