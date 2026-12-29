import { createSignal, createMemo, For, Show, onCleanup } from "solid-js";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n";
import { toastStore } from "@/lib/toast";
import {
  inspectStory,
  storyText,
  renameScene,
  type Scene,
  type Choice,
} from "@/lib/story";
import { portableGame } from "@/lib/project-export";
import type { Project } from "@/lib/creative";
import { creativeStore } from "@/lib/store/creative-store";
import { sceneBindings, sceneImages } from "@/lib/picture-plan";

const field =
  "w-full min-w-0 rounded-lg border bg-background px-3 py-2 text-sm";
export default function StoryEditor(props: {
  project: Project;
  write: (text: string) => void;
}) {
  const { t } = useI18n();
  const graph = createMemo(() => inspectStory(props.project.drafts[3]));
  const scenes = () => graph().scenes;
  const [selected, setSelected] = createSignal(0);
  const index = () => Math.min(selected(), scenes().length - 1);
  const current = () => scenes()[index()];
  const names = () => scenes().map((s) => s.name);
  const picture = () => sceneImages(props.project, names())[index()];
  function assign(asset: string) {
    close();
    const other = sceneBindings(props.project, names()).filter(
      (item) => item.name !== current().name,
    );
    if (asset) other.push({ name: current().name, asset: Number(asset) });
    creativeStore.edit(props.project.id, { scenePictures: other });
  }
  const [preview, setPreview] = createSignal<{ text: string; html: string }>();
  const [preparing, setPreparing] = createSignal(false);
  let generation = 0;
  function close() {
    generation++;
    setPreview(undefined);
    setPreparing(false);
  }
  onCleanup(close);
  async function play() {
    close();
    const request = generation;
    setPreparing(true);
    const p = props.project;
    try {
      // 沙箱无法使用外层窗口的 Blob URL，直接试玩最终的离线游戏文件。
      const html = await portableGame(p, t("projects.restart"));
      if (request === generation) setPreview({ text: p.drafts[3], html });
    } catch {
      if (request === generation) toastStore.error(t("projects.failed"));
    } finally {
      if (request === generation) setPreparing(false);
    }
  }
  const playing = () => preview()?.text === props.project.drafts[3];
  function save(list: Scene[]) {
    close();
    props.write(storyText(list));
  }
  function update(change: Partial<Scene>) {
    save(scenes().map((s, i) => (i === index() ? { ...s, ...change } : s)));
  }
  function editChoice(n: number, change: Partial<Choice>) {
    update({
      choices: current().choices.map((c, i) =>
        i === n ? { ...c, ...change } : c,
      ),
    });
  }
  function append(link: boolean) {
    let n = scenes().length + 1;
    const names = new Set(scenes().map((s) => s.name));
    while (names.has(t("branch.scene") + " " + n)) n++;
    const name = t("branch.scene") + " " + n;
    const next = scenes().map((s, i) =>
      link && i === index()
        ? {
            ...s,
            choices: [
              ...s.choices,
              { label: t("branch.continue"), target: name },
            ],
          }
        : s,
    );
    next.push({ name, body: "", choices: [] });
    save(next);
    setSelected(next.length - 1);
  }
  function remove() {
    if (!confirm(t("branch.confirm"))) return;
    const deleted = current().name;
    const unique = scenes().filter((s) => s.name === deleted).length === 1;
    const next = scenes()
      .filter((_, i) => i !== index())
      .map((s) =>
        unique
          ? { ...s, choices: s.choices.filter((c) => c.target !== deleted) }
          : s,
      );
    if (unique && props.project.scenePictures)
      creativeStore.edit(props.project.id, {
        scenePictures: props.project.scenePictures.filter(
          (a) => a.name !== deleted,
        ),
      });
    save(next);
    setSelected(0);
  }
  function safe(value: string, body = false) {
    const result = value.replace(/／/g, "/");
    return body ? result : result.replace(/>/g, "＞");
  }
  return (
    <section class="space-y-3 rounded-xl border p-3 text-sm">
      <div class="flex flex-wrap items-center gap-2">
        <h4 class="mr-auto font-semibold">
          {t("branch.title")} · {scenes().length}
        </h4>
        <Button
          size="sm"
          onClick={() => (playing() ? close() : play())}
          disabled={preparing() || !!graph().issues.length}
        >
          {preparing() ? "…" : t(playing() ? "branch.close" : "branch.test")}
        </Button>
      </div>
      <Show when={playing()}>
        <iframe
          class="h-96 w-full rounded-lg bg-slate-950"
          sandbox="allow-scripts"
          title={t("branch.test")}
          srcdoc={preview()?.html}
        />
      </Show>
      <Show
        when={props.project.drafts[3].trim()}
        fallback={
          <Button variant="outline" onClick={() => append(false)}>
            {t("branch.create")}
          </Button>
        }
      >
        <Show when={graph().issues.length}>
          <div
            class="max-h-32 space-y-1 overflow-auto rounded-lg bg-amber-500/10 p-2"
            role="status"
          >
            <For each={graph().issues}>
              {(issue) => (
                <button
                  class="block w-full break-words text-left text-xs leading-5 hover:underline"
                  onClick={() => {
                    if (issue.code === "format") {
                      const editor = document.getElementById(
                        "creative-draft",
                      ) as HTMLTextAreaElement;
                      const lines = editor.value.split("\n");
                      const start = lines
                        .slice(0, issue.index)
                        .reduce((n, s) => n + s.length + 1, 0);
                      editor.focus();
                      editor.setSelectionRange(
                        start,
                        start + lines[issue.index].length,
                      );
                    } else setSelected(issue.index);
                  }}
                >
                  {issue.index + 1} · {t(`branch.${issue.code}` as const)}{" "}
                  {issue.detail}
                </button>
              )}
            </For>
          </div>
        </Show>
        <Show when={current()}>
          <div class="grid min-w-0 gap-3 lg:grid-cols-[minmax(140px,0.75fr)_minmax(0,2fr)]">
            <div class="max-h-80 space-y-1 overflow-auto">
              <For each={scenes().map((_, i) => i)}>
                {(i) => (
                  <button
                    type="button"
                    aria-pressed={i === index() ? "true" : "false"}
                    class="block w-full rounded-lg border p-2 text-left hover:bg-muted aria-pressed:border-primary/50 aria-pressed:bg-primary/10"
                    onClick={() => setSelected(i)}
                  >
                    <span class="block truncate font-medium">
                      {i + 1} · {scenes()[i].name}
                    </span>
                    <span class="block truncate text-xs text-muted-foreground">
                      {i === 0 ? t("branch.first") + " · " : ""}
                      {scenes()[i].choices.length
                        ? "→ " +
                          scenes()
                            [i].choices.map((c) => c.target)
                            .join(" / ")
                        : t("branch.end")}
                    </span>
                  </button>
                )}
              </For>
            </div>
            <div class="min-w-0 space-y-3">
              <label class="block">
                {t("branch.name")}
                <Input
                  aria-label={t("branch.name")}
                  value={current().name}
                  onChange={(e) => {
                    const result = renameScene(
                      scenes(),
                      index(),
                      e.currentTarget.value,
                    );
                    if (result) {
                      e.currentTarget.value = result[index()].name;
                      if (props.project.scenePictures) {
                        const old = current().name;
                        const name = result[index()].name;
                        if (old !== name)
                          creativeStore.edit(props.project.id, {
                            scenePictures: props.project.scenePictures
                              .filter((a) => a.name !== name)
                              .map((a) =>
                                a.name === old ? { ...a, name } : a,
                              ),
                          });
                      }
                      save(result);
                    } else {
                      e.currentTarget.value = current().name;
                      toastStore.error(t("branch.invalid"));
                    }
                  }}
                />
              </label>
              <Show
                when={props.project.files.some((file) =>
                  file.type.startsWith("image/"),
                )}
              >
                <label class="block">
                  {t("pictures.sceneArt")}
                  <select
                    class={field}
                    aria-label={t("pictures.sceneArt")}
                    disabled={
                      !current().name ||
                      scenes().filter((s) => s.name === current().name)
                        .length !== 1
                    }
                    value={picture() ?? ""}
                    onChange={(e) => assign(e.currentTarget.value)}
                  >
                    <option value="" selected={picture() === undefined}>
                      {t("lettering.none")}
                    </option>
                    <For each={props.project.files}>
                      {(file, i) => (
                        <Show when={file.type.startsWith("image/")}>
                          <option value={i()} selected={picture() === i()}>
                            {i() + 1}. {file.name}
                          </option>
                        </Show>
                      )}
                    </For>
                  </select>
                </label>
                <Show when={props.project.scenePictures}>
                  <button
                    class="text-xs text-primary"
                    onClick={() => {
                      close();
                      creativeStore.edit(props.project.id, {
                        scenePictures: undefined,
                      });
                    }}
                  >
                    {t("pictures.sequence")}
                  </button>
                </Show>
              </Show>
              <textarea
                rows={3}
                class={field}
                aria-label={t("branch.body")}
                placeholder={t("branch.body")}
                value={current().body}
                onInput={(e) =>
                  update({
                    body: safe(
                      e.currentTarget.value.replace(/[\r\n]+/g, " "),
                      true,
                    ),
                  })
                }
              />
              <For each={current().choices.map((_, i) => i)}>
                {(i) => (
                  <div class="flex items-center gap-1">
                    <Input
                      class="min-w-0 flex-1"
                      aria-label={t("branch.choice") + " " + (i + 1)}
                      placeholder={t("branch.choice")}
                      value={current().choices[i].label}
                      onInput={(e) =>
                        editChoice(i, { label: safe(e.currentTarget.value) })
                      }
                    />
                    <span>→</span>
                    <select
                      class={field + " flex-1"}
                      aria-label={t("branch.target") + " " + (i + 1)}
                      value={current().choices[i].target}
                      onChange={(e) =>
                        editChoice(i, { target: e.currentTarget.value })
                      }
                    >
                      <option
                        value=""
                        disabled
                        selected={
                          !scenes().some(
                            (s) => s.name === current().choices[i].target,
                          )
                        }
                      >
                        {t("branch.target")}
                      </option>
                      <For each={scenes().map((s) => s.name)}>
                        {(name) => (
                          <option
                            value={name}
                            selected={name === current().choices[i].target}
                          >
                            {name}
                          </option>
                        )}
                      </For>
                    </select>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={t("branch.unlink") + " " + (i + 1)}
                      onClick={() =>
                        update({
                          choices: current().choices.filter((_, n) => n !== i),
                        })
                      }
                    >
                      ×
                    </Button>
                  </div>
                )}
              </For>
              <div class="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => append(true)}
                >
                  {t("branch.link")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={scenes().length < 2}
                  onClick={() =>
                    update({
                      choices: [
                        ...current().choices,
                        {
                          label: t("branch.continue"),
                          target: scenes().find((_, i) => i !== index())!.name,
                        },
                      ],
                    })
                  }
                >
                  {t("branch.add")}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  class="text-destructive"
                  onClick={remove}
                >
                  {t("branch.remove")}
                </Button>
              </div>
            </div>
          </div>
          <p class="text-xs text-muted-foreground">{t("branch.help")}</p>
        </Show>
      </Show>
    </section>
  );
}
