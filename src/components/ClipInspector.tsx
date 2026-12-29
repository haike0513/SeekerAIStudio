import { For, Show } from "solid-js";
import { useI18n } from "@/lib/i18n";
import type { Clip } from "@/lib/timeline";
import { toastStore } from "@/lib/toast";
import { Input } from "@/components/ui/input";

interface Props {
  clip: Clip;
  file: File;
  onEdit: (patch: Partial<Clip>) => void;
  move: (offset: number) => void;
  duplicate: () => void;
  separate: () => void;
  remove: () => void;
}

const action = "rounded-lg border px-2.5 py-1.5 text-xs hover:bg-muted";
const fields = [
  "trim",
  "duration",
  "start",
  "volume",
  "fadeIn",
  "fadeOut",
] as const;
type Field = (typeof fields)[number];

export default function ClipInspector(props: Props) {
  const { t } = useI18n();
  const still = () => props.file.type.startsWith("image/");
  const picture = () => props.clip.track === "picture";
  const visible = (k: Field) =>
    k === "start" ? !picture() : (k !== "trim" && k !== "volume") || !still();
  const value = (k: Field) =>
    k === "volume"
      ? Math.round(props.clip.volume * 100)
      : (props.clip[k] ?? "");
  function change(k: Field, input: HTMLInputElement) {
    const c = props.clip;
    if (k === "start" && input.value === "" && !input.validity.badInput) {
      props.onEdit({ start: null });
      return;
    }
    const n = input.valueAsNumber;
    const invalid = () => {
      input.value = String(value(k));
      toastStore.error(t("timeline.range"));
    };
    if (!Number.isFinite(n) || n < 0 || !input.validity.valid) return invalid();
    if (k === "volume") {
      props.onEdit({ volume: n / 100 });
      return;
    }
    if (k === "trim" || k === "duration") {
      const trim = k === "trim" ? n : c.trim;
      const duration =
        k === "duration"
          ? n
          : Math.min(
              c.duration,
              Math.round(((c.sourceDuration ?? 0) - trim) * 1000) / 1000,
            );
      if (
        duration <= 0 ||
        (c.sourceDuration !== null &&
          trim + duration > c.sourceDuration + 0.001)
      )
        return invalid();
      props.onEdit({
        trim,
        duration,
        fadeIn: Math.min(duration, c.fadeIn),
        fadeOut: Math.min(duration, c.fadeOut),
      });
    } else props.onEdit({ [k]: n });
  }
  return (
    <section class="space-y-3 rounded-xl border bg-background p-3">
      <div class="flex flex-wrap items-center gap-2">
        <span class="min-w-24 flex-1 truncate text-sm font-medium">
          {props.file.name}
        </span>
        <Show when={!picture()}>
          <select
            class="rounded border bg-background p-1 text-sm"
            aria-label={t("timeline.track")}
            value={props.clip.track}
            onChange={(e) =>
              props.onEdit({
                track: e.currentTarget.value === "voice" ? "voice" : "sound",
              })
            }
          >
            <option value="sound">{t("timeline.sound")}</option>
            <option value="voice">{t("timeline.voice")}</option>
          </select>
        </Show>
        <Show when={picture() && !still() && props.clip.volume > 0}>
          <button
            class={action}
            title={t("score.separateHelp")}
            onClick={props.separate}
          >
            {t("score.separate")}
          </button>
        </Show>
        <Show when={props.clip.voiceShot || props.clip.originalShot}>
          <button
            class="rounded-md border px-2 py-1 text-xs hover:bg-muted"
            onClick={() => props.onEdit({ start: props.clip.start })}
          >
            {t("speech.detach")}
          </button>
        </Show>
        <Show when={props.clip.sourceDuration}>
          <small>
            {props.clip.sourceDuration} {t("timeline.seconds")}
          </small>
        </Show>
      </div>
      <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <For each={fields}>
          {(k) => (
            <Show when={visible(k)}>
              <label class="space-y-1 text-xs text-muted-foreground">
                <span class="block">
                  {k === "start"
                    ? t("timeline.at")
                    : t(`timeline.${k}` as const)}
                </span>
                <Input
                  class="h-9 text-foreground"
                  type="number"
                  step={k === "volume" ? "1" : "any"}
                  min={k === "duration" ? 0.001 : 0}
                  max={
                    k === "volume"
                      ? 200
                      : k === "fadeIn" || k === "fadeOut"
                        ? props.clip.duration
                        : undefined
                  }
                  value={value(k)}
                  placeholder={k === "start" ? t("timeline.auto") : ""}
                  onChange={(e) => change(k, e.currentTarget)}
                />
              </label>
            </Show>
          )}
        </For>
      </div>
      <Show when={!still() && props.clip.track !== "voice"}>
        <label class="flex flex-wrap items-center gap-2 text-xs">
          {t("score.duck")} · {Math.round((props.clip.duck ?? 0) * 100)}%
          <input
            aria-label={t("score.clipDuck")}
            class="min-w-0 flex-1"
            type="range"
            min="0"
            max="100"
            value={Math.round((props.clip.duck ?? 0) * 100)}
            onInput={(e) =>
              props.onEdit({ duck: e.currentTarget.valueAsNumber / 100 })
            }
          />
        </label>
      </Show>
      <Show when={picture()}>
        <textarea
          rows={2}
          aria-label={t("timeline.caption")}
          placeholder={t("timeline.caption")}
          value={props.clip.caption}
          class="block w-full rounded-lg border bg-background p-2 text-sm"
          onInput={(e) => props.onEdit({ caption: e.currentTarget.value })}
        />
      </Show>
      <div class="flex flex-wrap gap-1.5">
        <button class={action} onClick={() => props.move(-1)}>
          {t("timeline.previous")}
        </button>
        <button class={action} onClick={() => props.move(1)}>
          {t("timeline.next")}
        </button>
        <button class={action} onClick={props.duplicate}>
          {t("timeline.duplicate")}
        </button>
        <button
          class={action + " ml-auto text-destructive"}
          onClick={props.remove}
        >
          {t("timeline.delete")}
        </button>
      </div>
    </section>
  );
}
