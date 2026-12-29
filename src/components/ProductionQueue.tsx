import ProductionPreview from "./ProductionPreview";
import BatchDelivery from "./BatchDelivery";
import { createMemo, createSignal, For, Show, onCleanup } from "solid-js";
import { Button } from "@/components/ui/button";
import { creativeStore as store } from "@/lib/store/creative-store";
import { isTauriRuntime } from "@/lib/tauri";
import { toolStore } from "@/lib/tools";
import { useI18n } from "@/lib/i18n";
import type { Project } from "@/lib/creative";
import {
  productionRows,
  motionIntent,
  sameWork,
  type ProductionRow,
  type MotionIntent,
} from "@/lib/production";

interface Choice {
  row: ProductionRow;
  motion?: MotionIntent[];
}
interface Report {
  row: ProductionRow;
  error?: string;
  endpoint: string;
}
const small =
  "rounded-md border bg-background px-2 py-1 text-xs hover:bg-muted disabled:opacity-50";

export default function ProductionQueue(props: {
  current?: Project;
  open: (id: string) => void;
}) {
  const { t } = useI18n();
  const [expanded, setExpanded] = createSignal(false);
  const [choices, setChoices] = createSignal<Record<string, Choice>>({});
  const [reports, setReports] = createSignal<Record<string, Report>>({});
  const [running, setRunning] = createSignal("");
  const [stopped, setStopped] = createSignal(false);
  onCleanup(() => setStopped(true));
  const rows = createMemo(() =>
    expanded() || running() ? store.items().flatMap(productionRows) : [],
  );
  const lookup = createMemo(() => new Map(rows().map((r) => [r.id, r])));
  const active = () =>
    store
      .items()
      .reduce(
        (n, p) =>
          n +
          (p.jobs ?? []).filter((j) => j.state === "waiting").length +
          (p.pictureJobs ?? []).filter((j) => j.state === "waiting").length,
        0,
      );
  const selected = () => rows().filter((r) => choices()[r.id]);
  const enabled = () => isTauriRuntime() && toolStore.state.comfyui.enabled;
  const available = (r: ProductionRow) =>
    !!r.work && !store.submitting().includes(r.project.id);
  const endpoint = () => toolStore.state.comfyui.baseUrl;
  const intent = (r: ProductionRow) =>
    r.work?.kind === "pictures"
      ? motionIntent(r.project, r.work.plan)
      : undefined;
  function unchanged(choice: Choice, row: ProductionRow) {
    return (
      sameWork(choice.row, row) &&
      (!choice.motion ||
        JSON.stringify(intent(row)) === JSON.stringify(choice.motion))
    );
  }
  function choose(row: ProductionRow, on: boolean, motion = false) {
    setChoices((prev) => {
      const next = { ...prev };
      if (on) next[row.id] = { row, motion: motion ? intent(row) : undefined };
      else delete next[row.id];
      return next;
    });
  }
  function select(linked: boolean) {
    const ids = new Set(
      props.current?.adaptations?.targets.map((r) => r.created),
    );
    setChoices(
      Object.fromEntries(
        rows()
          .filter((r) => available(r) && (!linked || ids.has(r.project.id)))
          .map((row) => [row.id, { row }]),
      ),
    );
  }
  function toggle(r: ProductionRow) {
    const job = r.job;
    if (!job) return;
    const resume = job.state === "paused";
    if ("rows" in job)
      (resume ? store.resumePictures : store.pausePictures)(r.project.id, job);
    else (resume ? store.resume : store.pause)(r.project.id, job);
  }
  async function run(dry: boolean) {
    if (running() || !enabled()) return;
    const source = endpoint();
    const batch = selected().map((row) => choices()[row.id]);
    setStopped(false);
    try {
      for (const choice of batch) {
        if (stopped()) break;
        const row = choice.row;
        const current = lookup().get(row.id);
        const work = row.work;
        setRunning(row.id);
        try {
          if (!enabled() || source !== endpoint())
            throw Error(t("projects.engine"));
          if (
            !current ||
            !work ||
            !available(current) ||
            !unchanged(choice, current)
          )
            throw Error(t("production.changed"));
          const id = row.project.id;
          if (work.kind === "pictures")
            await store.submitPictures(id, work.plan, dry, choice.motion);
          else if (work.kind === "shots")
            await store.submit(id, work.shots[0], dry, work.shots);
          else await store.submit(id, work.draft, dry);
          if (!dry) choose(row, false);
          setReports((prev) => {
            const next = { ...prev };
            if (dry) next[row.id] = { row, endpoint: source };
            else delete next[row.id];
            return next;
          });
        } catch (e) {
          setReports((prev) => ({
            ...prev,
            [row.id]: { row, endpoint: source, error: String(e) },
          }));
        }
      }
    } finally {
      setRunning("");
    }
  }
  return (
    <details
      class="rounded-xl border bg-card p-4 text-sm shadow-sm"
      onToggle={(e) => setExpanded(e.currentTarget.open)}
    >
      <summary class="cursor-pointer font-semibold">
        {t("production.title")}{" "}
        <span class="ml-2 text-xs font-normal text-muted-foreground">
          {active()} {t("production.active")}
        </span>
      </summary>
      <Show when={expanded()}>
        <p class="mt-2 text-xs leading-5 text-muted-foreground">
          {t("production.help")}
        </p>
        <Show
          when={rows().length}
          fallback={<p class="mt-3">{t("production.empty")}</p>}
        >
          <div class="my-3 flex flex-wrap items-center gap-2">
            <button
              class={small}
              disabled={!!running()}
              onClick={() => select(false)}
            >
              {t("production.all")}
            </button>
            <Show
              when={props.current?.adaptations?.targets.some((r) => r.created)}
            >
              <button
                class={small}
                disabled={!!running()}
                onClick={() => select(true)}
              >
                {t("production.linked")}
              </button>
            </Show>
            <button
              class={small}
              disabled={!!running()}
              onClick={() => setChoices({})}
            >
              {t("production.none")}
            </button>
          </div>
          <div class="max-h-[50vh] divide-y overflow-y-auto rounded-xl border">
            <For each={rows().map((r) => r.id)}>
              {(id) => {
                const row = () => lookup().get(id)!;
                const p = () => row().project;
                const choice = () => choices()[id];
                const job = () => row().job;
                const report = () => reports()[id];
                const validReport = () =>
                  report()?.endpoint === endpoint() &&
                  sameWork(report().row, row());
                const kind = () =>
                  row().kind === "media"
                    ? (p().generation?.kind ?? "media")
                    : row().kind;
                const follow = () =>
                  row().kind === "pictures" &&
                  store.following().includes(p().id) &&
                  job()?.state === "waiting";
                return (
                  <div class="min-w-0 space-y-2 p-3">
                    <div class="flex flex-wrap items-center gap-2">
                      <label class="flex min-w-0 flex-1 basis-52 items-center gap-2">
                        <input
                          type="checkbox"
                          disabled={
                            !!running() || (!choice() && !available(row()))
                          }
                          checked={!!choice()}
                          onChange={(e) =>
                            choose(row(), e.currentTarget.checked)
                          }
                        />
                        <span class="truncate" title={p().name}>
                          {p().name}
                        </span>
                        <span class="shrink-0 text-xs text-muted-foreground">
                          {t(`production.${kind()}` as const)} {row().count}/
                          {row().total}
                        </span>
                      </label>
                      <Show when={job()}>
                        <span class="text-xs">
                          {t(`projects.${job()!.state}` as const)}
                        </span>
                        <Show
                          when={
                            job()!.state === "waiting" ||
                            job()!.state === "paused"
                          }
                        >
                          <button
                            class={small}
                            disabled={!!running()}
                            onClick={() => toggle(row())}
                          >
                            {t(
                              job()!.state === "waiting"
                                ? "projects.pause"
                                : "projects.resume",
                            )}
                          </button>
                        </Show>
                      </Show>
                      <button class={small} onClick={() => props.open(p().id)}>
                        {t("production.open")}
                      </button>
                    </div>
                    <Show when={row().work}>
                      <ProductionPreview
                        work={row().work!}
                        project={p()}
                        motion={choice()?.motion}
                      />
                    </Show>
                    <Show when={choice() && !unchanged(choice(), row())}>
                      <p class="text-xs text-destructive">
                        {t("production.changed")}
                      </p>
                    </Show>
                    <Show when={choice() && intent(row())}>
                      <label class="flex items-start gap-2 text-xs leading-5">
                        <input
                          class="mt-1"
                          type="checkbox"
                          disabled={!!running()}
                          checked={!!choice()?.motion}
                          onChange={(e) =>
                            choose(row(), true, e.currentTarget.checked)
                          }
                        />
                        {t("production.follow")}
                      </label>
                    </Show>
                    <Show when={follow()}>
                      <button
                        class={small}
                        onClick={() => store.cancelMotion(p().id)}
                      >
                        {t("production.stopMotion")}
                      </button>
                    </Show>
                    <Show
                      when={running() === id}
                      fallback={
                        <Show
                          when={validReport()}
                          fallback={
                            <Show when={job()?.error}>
                              <p class="break-all text-xs text-destructive">
                                {job()?.error}
                              </p>
                            </Show>
                          }
                        >
                          <p
                            class={
                              report()?.error
                                ? "break-all text-xs text-destructive"
                                : "text-xs text-primary"
                            }
                          >
                            {report()?.error ?? t("production.checked")}
                          </p>
                        </Show>
                      }
                    >
                      <p role="status" class="text-xs text-primary">
                        {t("projects.running")}
                      </p>
                    </Show>
                  </div>
                );
              }}
            </For>
          </div>
          <Show
            when={enabled()}
            fallback={<p class="mt-3 text-xs">{t("projects.enableComfy")}</p>}
          >
            <div class="mt-3 flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={!!running() || !selected().length}
                onClick={() => run(true)}
              >
                {t("production.check")}
              </Button>
              <Button
                size="sm"
                disabled={!!running() || !selected().length}
                onClick={() => run(false)}
              >
                {t("production.submit")} · {selected().length}
              </Button>
              <Show when={running()}>
                <button
                  class={small}
                  disabled={stopped()}
                  onClick={() => setStopped(true)}
                >
                  {t("production.stop")}
                </button>
              </Show>
            </div>
          </Show>
        </Show>
      </Show>
      <BatchDelivery current={props.current} />
    </details>
  );
}
