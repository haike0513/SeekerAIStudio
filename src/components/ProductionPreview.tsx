import { createSignal, For, Show } from "solid-js";
import type { Work, MotionIntent } from "@/lib/production";
import type { Project } from "@/lib/creative";
import { useI18n } from "@/lib/i18n";
import { referencePrompt } from "@/lib/reference-assets";

export default function ProductionPreview(props: {
  work: Work;
  project: Project;
  motion?: MotionIntent[];
}) {
  const { t } = useI18n();
  const [expanded, setExpanded] = createSignal(false);
  function lines() {
    const work = props.work;
    const inputs =
      work.kind === "pictures"
        ? work.plan.rows
        : work.kind === "media"
          ? [work.draft]
          : work.shots;
    return inputs.map((item, i) => {
      const files =
        item.images?.map((r) => r.asset) ??
        ("firstFrame" in item ? [item.firstFrame, item.lastFrame] : []);
      const settings = [
        t("projects.seed") + " " + item.seed,
        work.kind === "pictures"
          ? work.plan.width + " × " + work.plan.height
          : "seconds" in item
            ? t("projects.seconds") + " " + item.seconds
            : "",
      ];
      const next = props.motion?.[i];
      return [
        settings.join(" · "),
        files
          .flatMap((n) =>
            n === undefined
              ? []
              : [props.project.files[n]?.name ?? t("projects.frameMissing")],
          )
          .join(" · "),
        referencePrompt(item),
        "lyrics" in item ? item.lyrics : "",
        next
          ? t("production.shots") +
            " · " +
            t("projects.seconds") +
            " " +
            next.seconds +
            "\n" +
            next.prompt
          : "",
      ]
        .filter(Boolean)
        .join("\n");
    });
  }
  return (
    <details
      class="text-xs"
      onToggle={(e) => setExpanded(e.currentTarget.open)}
    >
      <summary class="cursor-pointer text-primary">
        {t("production.inspect")}
      </summary>
      <Show when={expanded()}>
        <ol class="mt-2 max-h-52 list-decimal space-y-2 overflow-y-auto rounded-lg bg-muted/60 p-3 pl-8">
          <For each={lines()}>
            {(text) => (
              <li class="whitespace-pre-wrap break-all leading-5">{text}</li>
            )}
          </For>
        </ol>
      </Show>
    </details>
  );
}
