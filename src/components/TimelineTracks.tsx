import { createMemo, createSignal, For, Show } from "solid-js";
import { ZoomIn, ZoomOut } from "@lucide/solid";
import { useI18n } from "@/lib/i18n";
import {
  lanes,
  tracks,
  timecode,
  type Cue,
  type Sequence,
} from "@/lib/timeline";

interface Props {
  sequence: Sequence;
  files: File[];
  video: boolean;
  position: number;
  selected?: string;
  onSelect: (cue: Cue) => void;
  onSeek: (time: number) => void;
}
const colors = {
  picture: "border-indigo-500/40 bg-indigo-500/20",
  sound: "border-teal-500/40 bg-teal-500/20",
  voice: "border-amber-500/40 bg-amber-500/20",
};

export default function TimelineTracks(props: Props) {
  const { t } = useI18n();
  const [zoom, setZoom] = createSignal(1);
  const total = createMemo(
    () => props.sequence.cues.reduce((n, c) => Math.max(n, c.end), 0) || 1,
  );
  const width = (v: number) => (100 * v) / total() + "%";
  const label = (cue: Cue) =>
    timecode(cue.at) + " · " + props.files[cue.asset]?.name;
  return (
    <div class="space-y-2 rounded-xl border bg-muted/50 p-2">
      <Show when={props.sequence.cues.length}>
        <div class="flex items-center gap-2">
          <select
            class="min-w-0 flex-1 rounded-md border bg-background p-1.5 text-xs"
            aria-label={t("timeline.clip")}
            value={props.selected}
            onChange={(e) => {
              const item = props.sequence.cues.find(
                (c) => c.id === e.currentTarget.value,
              );
              if (item) props.onSelect(item);
            }}
          >
            <For each={props.sequence.cues}>
              {(cue) => (
                <option value={cue.id} selected={props.selected === cue.id}>
                  {label(cue)}
                </option>
              )}
            </For>
          </select>
          <button
            class="p-1 disabled:opacity-30"
            aria-label={t("timeline.zoomOut")}
            disabled={zoom() <= 1}
            onClick={() => setZoom((z) => z / 2)}
          >
            <ZoomOut size={16} />
          </button>
          <button
            class="p-1 disabled:opacity-30"
            aria-label={t("timeline.zoomIn")}
            disabled={zoom() >= 16}
            onClick={() => setZoom((z) => z * 2)}
          >
            <ZoomIn size={16} />
          </button>
        </div>
      </Show>
      <div class="overflow-x-auto">
        <div class="relative space-y-1" style={{ width: zoom() * 100 + "%" }}>
          <button
            type="button"
            class="flex w-full justify-between font-mono text-[10px] text-muted-foreground"
            aria-label={t("timeline.title")}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              props.onSeek(
                Math.max(
                  0,
                  Math.min(
                    props.sequence.duration,
                    (total() * (e.clientX - rect.left)) / rect.width,
                  ),
                ),
              );
            }}
          >
            <For each={Array.from({ length: 4 * zoom() + 1 }, (_, i) => i)}>
              {(i) => (
                <span>
                  {Number(((total() * i) / (4 * zoom())).toFixed(2))}
                  {t("timeline.seconds")}
                </span>
              )}
            </For>
          </button>
          <For each={tracks}>
            {(track) => {
              const rows = createMemo(() => lanes(props.sequence.cues, track));
              return (
                <Show when={props.video || track !== "picture"}>
                  <div class="space-y-0.5">
                    <span class="sticky left-0 text-[11px] font-medium text-muted-foreground">
                      {t(`timeline.${track}` as const)}
                    </span>
                    <For each={rows()}>
                      {(row) => (
                        <div class="relative h-9 rounded-md bg-background/80">
                          <For each={row}>
                            {(cue) => (
                              <button
                                class={
                                  "absolute inset-y-0 min-w-px truncate rounded-md border text-left text-xs aria-pressed:ring-2 aria-pressed:ring-inset aria-pressed:ring-primary " +
                                  colors[track]
                                }
                                title={label(cue)}
                                aria-pressed={
                                  props.selected === cue.id ? "true" : "false"
                                }
                                style={{
                                  left: width(cue.at),
                                  width: width(cue.duration),
                                }}
                                onClick={() => props.onSelect(cue)}
                              >
                                <span class="px-2">
                                  {props.files[cue.asset]?.name} ·{" "}
                                  {Number(cue.duration.toFixed(3))}{" "}
                                  {t("timeline.seconds")}
                                </span>
                              </button>
                            )}
                          </For>
                        </div>
                      )}
                    </For>
                  </div>
                </Show>
              );
            }}
          </For>
          <Show
            when={
              total() > props.sequence.duration && props.sequence.duration > 0
            }
          >
            <div
              class="pointer-events-none absolute inset-y-0 right-0 border-l border-dashed border-muted-foreground bg-muted/50"
              style={{ width: width(total() - props.sequence.duration) }}
            />
          </Show>
          <div
            class="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-primary"
            style={{ left: width(props.position) }}
          />
        </div>
      </div>
    </div>
  );
}
