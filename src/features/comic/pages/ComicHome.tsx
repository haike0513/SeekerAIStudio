import { createSignal } from "solid-js";
import { useNavigate } from "@solidjs/router";
import MediaLibrary from "@/components/MediaLibrary";
import { Button } from "@/components/ui/button";
import { newProject } from "@/lib/creative";
import { panel as makePanel, type ComicSheet } from "@/lib/comic-layout";
import { creativeStore } from "@/lib/store/creative-store";
import { useI18n } from "@/lib/i18n";
import { toastStore } from "@/lib/toast";
import { useComicStore } from "../stores/comicStore";

export default function ComicHome() {
  const { state } = useComicStore();
  const { t } = useI18n();
  const navigate = useNavigate();
  const [copying, setCopying] = createSignal(false);
  async function copy() {
    if (copying()) return;
    setCopying(true);
    try {
      await creativeStore.load();
      const p = newProject("comic", state.title);
      p.drafts[0] = state.pages.map((page) => page.prompt).join("\n\n");
      p.drafts[2] = state.pages
        .map((page) => page.bubbles.map((b) => b.text).join("\n"))
        .join("\n\n");
      p.drafts[3] = state.pages
        .map((page) => page.panels.map((panel) => panel.prompt).join("\n"))
        .join("\n\n");
      const sheets: ComicSheet[] = [];
      for (const page of state.pages) {
        const converted = page.panels.map((source) => ({
          ...makePanel(),
          prompt: source.prompt,
        }));
        for (const bubble of page.bubbles) {
          const index = page.panels.findIndex(
            (r) =>
              bubble.x >= r.x &&
              bubble.y >= r.y &&
              bubble.x < r.x + r.width &&
              bubble.y < r.y + r.height,
          );
          const target = converted[index] ?? converted[0];
          if (!target) continue;
          if (!target.text) target.style = bubble.type;
          target.text = [target.text, bubble.text].filter(Boolean).join("\n");
        }
        for (let i = 0; i < converted.length; i += 4)
          sheets.push({ layout: "grid", panels: converted.slice(i, i + 4) });
        for (const [index, panel] of page.panels.entries()) {
          if (!panel.imageUrl) continue;
          if (
            !panel.imageUrl.startsWith("data:image/") &&
            !panel.imageUrl.startsWith("blob:")
          )
            throw Error();
          const blob = await (await fetch(panel.imageUrl)).blob();
          if (!blob.type.startsWith("image/") || !blob.size) throw Error();
          converted[index].asset = p.files.length;
          p.files.push(
            new File(
              [blob],
              "panel-" + (p.files.length + 1) + "." + blob.type.split("/")[1],
              { type: blob.type },
            ),
          );
        }
      }
      if (sheets.length)
        p.comic = { pages: sheets, selected: sheets[0].panels[0].id };
      p.step = p.files.length ? 4 : 3;
      if (!(await creativeStore.save(p))) throw Error();
      sessionStorage.setItem("creative-id", p.id);
      navigate("/projects");
    } catch {
      toastStore.error(t("projects.failed"));
    } finally {
      setCopying(false);
    }
  }
  return (
    <MediaLibrary kinds={["comic"]}>
      <div class="flex flex-wrap items-center gap-3 border-t pt-4">
        <a
          class="mr-auto text-sm text-primary hover:underline"
          href={`/comic/${state.id}`}
        >
          {t("library.panels")} · {state.title}
        </a>
        <Button disabled={copying()} onClick={copy}>
          {t("library.copy")}
        </Button>
      </div>
    </MediaLibrary>
  );
}
