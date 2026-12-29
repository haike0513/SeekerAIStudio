/**
 * 漫画分镜工坊 (/comic/:id)
 * 真实打通 LM Studio 提示词扩写 + ComfyUI (Anima 2.9B / Z-Image Turbo) / SD WebUI 单格与整页生图 + 全局作品画廊素材库
 */

import { type Component, createSignal, createMemo, For, Show } from "solid-js";
import { generateImage, generateText } from "ai";
import { useComicStore, type ComicPanel } from "../stores/comicStore";
import { registry, getLanguageModel } from "@/lib/ai";
import { modelStore } from "@/lib/store";
import { galleryStore } from "@/lib/store/gallery-store";
import { taskStore } from "@/lib/store/task-store";
import { toastStore } from "@/lib/toast";
import {
  toolStore,
  generateComfyUIImage,
  generateSDWebUIImage,
  getComfyUICheckpoints,
  updateComfyUIConfig,
} from "@/lib/tools";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import {
  Sparkles,
  Wand2,
  Loader2,
  Image as ImageIcon,
  Layers,
  CheckCircle2,
  RefreshCw,
} from "@lucide/solid";

export const ComicEditor: Component = () => {
  const { activePage, updatePanelPrompt, updatePagePrompt, setPanelStatus, setPanelImage } =
    useComicStore();

  const [selectedPanelId, setSelectedPanelId] = createSignal<string>("p1");
  const [expanding, setExpanding] = createSignal(false);
  const [batchGenerating, setBatchGenerating] = createSignal(false);

  const selectedPanel = createMemo<ComicPanel | undefined>(() => {
    const page = activePage();
    if (!page) return undefined;
    return page.panels.find((p) => p.id === selectedPanelId()) || page.panels[0];
  });

  async function resolveComfyCheckpoint(): Promise<string> {
    if (toolStore.state.comfyui.defaultCheckpoint) {
      return toolStore.state.comfyui.defaultCheckpoint;
    }
    const list = await getComfyUICheckpoints(toolStore.state.comfyui.baseUrl).catch(() => []);
    const picked =
      list.find((m) => /anima29b/i.test(m)) ||
      list.find((m) => /z_image_turbo/i.test(m)) ||
      list[0] ||
      "";
    if (picked) {
      updateComfyUIConfig({ defaultCheckpoint: picked, enabled: true });
    }
    return picked;
  }

  async function generateSinglePanel(panel: ComicPanel) {
    const page = activePage();
    if (!page) return;

    setPanelStatus(panel.id, "generating");
    const fullPrompt = `${page.prompt ? page.prompt + ", " : ""}${panel.prompt}`;
    const taskId = taskStore.start(`漫画分镜 ${panel.id.toUpperCase()}`, "正在提交绘图引擎...");
    const started = performance.now();

    try {
      let imageUrl = "";
      let usedModel = "comfyui";
      let usedEngine: "comfyui" | "sd-webui" | "cloud-api" = "comfyui";

      const ckpt = await resolveComfyCheckpoint();
      if (ckpt) {
        const res = await generateComfyUIImage(
          toolStore.state.comfyui.baseUrl,
          {
            prompt: fullPrompt,
            checkpoint: ckpt,
            width: panel.width > panel.height * 1.2 ? 1152 : 1024,
            height: panel.height > panel.width * 1.2 ? 1152 : 896,
            steps: /z_image.*turbo/i.test(ckpt) ? 9 : 22,
            cfg: /z_image.*turbo/i.test(ckpt) ? 1.0 : 4.5,
          },
          { onStatus: (s) => taskStore.update(taskId, s) }
        );
        if (!res.images[0]?.dataUrl) throw new Error("ComfyUI 未返回图片");
        imageUrl = res.images[0].dataUrl;
        usedModel = ckpt;
        usedEngine = "comfyui";
      } else if (toolStore.state.sdWebui.enabled) {
        const res = await generateSDWebUIImage(
          toolStore.state.sdWebui.baseUrl,
          { prompt: fullPrompt, width: 1024, height: 896 },
          toolStore.state.sdWebui.apiKey
        );
        if (!res.images[0]) throw new Error("SD WebUI 未返回图片");
        imageUrl = res.images[0];
        usedModel = toolStore.state.sdWebui.defaultModel || "sd-webui";
        usedEngine = "sd-webui";
      } else {
        const { images } = await generateImage({
          model: registry.imageModel("openai:gpt-image-1"),
          prompt: fullPrompt,
          n: 1,
          size: "1024x1024",
        });
        const img = images[0];
        imageUrl = img.base64 ? `data:image/png;base64,${img.base64}` : "";
        usedModel = "openai:gpt-image-1";
        usedEngine = "cloud-api";
      }

      if (!imageUrl) throw new Error("未获取到有效图像");
      setPanelImage(panel.id, imageUrl);
      galleryStore.addArtwork({
        title: `漫画分镜 ${panel.id.toUpperCase()}`,
        imageUrl,
        prompt: fullPrompt,
        engine: usedEngine,
        model: usedModel,
        width: 1024,
        height: 896,
        steps: 22,
        cfg: 4.5,
        seed: Math.floor(Math.random() * 2_147_483_647),
        durationMs: Math.round(performance.now() - started),
      });
      toastStore.success(`分镜 ${panel.id.toUpperCase()} 绘制完成`);
      taskStore.finish(taskId, "done", "分镜完成");
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      setPanelStatus(panel.id, "error");
      toastStore.error("分镜生成失败", msg);
      taskStore.finish(taskId, "error", msg);
    }
  }

  async function handleExpandPanelPrompt() {
    const panel = selectedPanel();
    if (!panel || expanding()) return;
    const fullModelId = modelStore.getDefaultFullModelId();
    const llm = getLanguageModel(fullModelId);
    if (!llm) {
      toastStore.error("请先启用大模型 API", "在「模型与工具 API」启用 LM Studio 或其他提供商");
      return;
    }

    setExpanding(true);
    try {
      const { text } = await generateText({
        model: llm,
        instructions:
          "你是专业漫画分镜提示词专家。请将用户的分镜描述扩写为高质量英文动漫分镜提示词（以 masterpiece, best quality, anime manga panel 开头，包含镜头景别、构图、人物动作、光影氛围）。只输出英文提示词本身。",
        prompt: panel.prompt,
        temperature: 0.7,
        maxOutputTokens: 220,
      });
      const cleaned = text.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
      if (cleaned) {
        updatePanelPrompt(panel.id, cleaned);
        toastStore.success("分镜提示词已扩写", fullModelId);
      }
    } catch (e) {
      toastStore.error("扩写失败", e instanceof Error ? e.message : String(e));
    } finally {
      setExpanding(false);
    }
  }

  async function handleGenerateAllPanels() {
    const page = activePage();
    if (!page || batchGenerating()) return;
    setBatchGenerating(true);
    try {
      for (const panel of page.panels) {
        await generateSinglePanel(panel);
      }
    } finally {
      setBatchGenerating(false);
    }
  }

  return (
    <div class="flex h-[calc(100vh-3.25rem)] w-full overflow-hidden">
      {/* 左栏：分镜格子列表 */}
      <aside class="w-60 shrink-0 border-r bg-card/80 backdrop-blur-md flex flex-col p-3.5 gap-3 overflow-y-auto">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-1.5 text-xs font-semibold">
            <Layers class="h-4 w-4 text-primary" />
            <span>分镜大纲 ({activePage()?.panels.length || 0})</span>
          </div>
          <Button
            size="sm"
            variant="secondary"
            class="h-7 rounded-lg text-[11px] gap-1"
            disabled={batchGenerating()}
            onClick={handleGenerateAllPanels}
          >
            <Show when={batchGenerating()} fallback={<Sparkles class="h-3 w-3 text-primary" />}>
              <Loader2 class="h-3 w-3 animate-spin" />
            </Show>
            整页生成
          </Button>
        </div>

        <div class="space-y-2 flex-1">
          <For each={activePage()?.panels || []}>
            {(panel, i) => {
              const active = () => selectedPanel()?.id === panel.id;
              return (
                <button
                  type="button"
                  onClick={() => setSelectedPanelId(panel.id)}
                  class={`w-full rounded-xl border p-2.5 text-left transition-all flex gap-2.5 items-center ${
                    active()
                      ? "border-primary bg-accent/60 shadow-2xs"
                      : "bg-background/70 hover:border-primary/40"
                  }`}
                >
                  <div class="h-12 w-12 shrink-0 overflow-hidden rounded-lg border bg-muted flex items-center justify-center">
                    <Show
                      when={panel.imageUrl}
                      fallback={<ImageIcon class="h-4 w-4 text-muted-foreground" />}
                    >
                      <img src={panel.imageUrl} class="h-full w-full object-cover" />
                    </Show>
                  </div>
                  <div class="min-w-0 flex-1 space-y-0.5">
                    <div class="flex items-center justify-between">
                      <span class="text-xs font-semibold">分镜 #{i() + 1}</span>
                      <Show when={panel.status === "done"}>
                        <CheckCircle2 class="h-3.5 w-3.5 text-emerald-500" />
                      </Show>
                      <Show when={panel.status === "generating"}>
                        <Loader2 class="h-3.5 w-3.5 animate-spin text-primary" />
                      </Show>
                    </div>
                    <p class="text-[11px] text-muted-foreground line-clamp-2">{panel.prompt}</p>
                  </div>
                </button>
              );
            }}
          </For>
        </div>
      </aside>

      {/* 中央：漫画排版画布 */}
      <section class="flex-1 overflow-auto p-6 flex items-start justify-center bg-muted/20">
        <div
          class="relative rounded-2xl border bg-white dark:bg-zinc-900 shadow-2xl shrink-0"
          style={{ width: "640px", height: "520px" }}
        >
          <Show when={activePage()}>
            {(page) => (
              <>
                <For each={page().panels}>
                  {(panel) => {
                    const isSelected = () => selectedPanel()?.id === panel.id;
                    return (
                      <div
                        class={`absolute rounded-lg border-2 overflow-hidden group cursor-pointer transition-all ${
                          isSelected()
                            ? "border-primary ring-2 ring-primary/30 z-10"
                            : "border-zinc-800 dark:border-zinc-300"
                        }`}
                        style={{
                          left: `${panel.x}px`,
                          top: `${panel.y}px`,
                          width: `${panel.width}px`,
                          height: `${panel.height}px`,
                        }}
                        onClick={() => setSelectedPanelId(panel.id)}
                      >
                        <Show
                          when={panel.imageUrl}
                          fallback={
                            <div class="h-full w-full flex flex-col items-center justify-center p-3 text-center bg-muted/40">
                              <p class="text-xs text-muted-foreground line-clamp-3 mb-2">
                                {panel.prompt}
                              </p>
                              <Button
                                size="sm"
                                variant="secondary"
                                class="h-7 rounded-lg text-xs gap-1"
                                disabled={panel.status === "generating"}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  generateSinglePanel(panel);
                                }}
                              >
                                <Show
                                  when={panel.status === "generating"}
                                  fallback={<Sparkles class="h-3 w-3 text-primary" />}
                                >
                                  <Loader2 class="h-3 w-3 animate-spin" />
                                </Show>
                                {panel.status === "generating" ? "绘制中..." : "AI 生成分镜"}
                              </Button>
                            </div>
                          }
                        >
                          <img src={panel.imageUrl} class="h-full w-full object-cover" />
                          <div class="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity">
                            <Button
                              size="sm"
                              variant="secondary"
                              class="h-7 rounded-lg text-xs studio-glass gap-1"
                              disabled={panel.status === "generating"}
                              onClick={(e) => {
                                e.stopPropagation();
                                generateSinglePanel(panel);
                              }}
                            >
                              <RefreshCw
                                class={`h-3 w-3 ${panel.status === "generating" ? "animate-spin" : ""}`}
                              />
                              重绘
                            </Button>
                          </div>
                        </Show>
                      </div>
                    );
                  }}
                </For>

                {/* 对话气泡 */}
                <For each={page().bubbles}>
                  {(b) => (
                    <div
                      class="pointer-events-none absolute z-20 rounded-full border-2 border-zinc-900 bg-white px-3 py-1 text-xs font-bold text-zinc-900 shadow-md"
                      style={{ left: `${b.x}px`, top: `${b.y}px` }}
                    >
                      {b.text}
                    </div>
                  )}
                </For>
              </>
            )}
          </Show>
        </div>
      </section>

      {/* 右栏：单格精修 + 全局作品画廊填格 */}
      <aside class="w-80 shrink-0 border-l bg-card/85 backdrop-blur-md p-4 flex flex-col gap-4 overflow-y-auto">
        <div class="space-y-1.5">
          <Label class="text-xs text-muted-foreground">整页统一画风提示词</Label>
          <textarea
            rows={2}
            class="w-full rounded-xl border bg-background/80 p-2.5 text-xs outline-none focus:ring-2 focus:ring-primary/30"
            value={activePage()?.prompt || ""}
            onInput={(e) => updatePagePrompt(e.currentTarget.value)}
          />
        </div>

        <Show when={selectedPanel()}>
          {(panel) => (
            <div class="space-y-3 rounded-2xl border bg-background/70 p-3.5">
              <div class="flex items-center justify-between">
                <span class="text-xs font-semibold">当前分镜：{panel().id.toUpperCase()}</span>
                <Badge variant="outline" class="text-[10px] font-mono">
                  {panel().width}×{panel().height}
                </Badge>
              </div>

              <textarea
                rows={4}
                class="w-full rounded-xl border bg-card p-2.5 text-xs leading-relaxed outline-none focus:ring-2 focus:ring-primary/30"
                value={panel().prompt}
                onInput={(e) => updatePanelPrompt(panel().id, e.currentTarget.value)}
                placeholder="输入该分镜的画面描述..."
              />

              <div class="flex gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  class="flex-1 rounded-xl text-xs gap-1"
                  disabled={expanding()}
                  onClick={handleExpandPanelPrompt}
                >
                  <Show when={expanding()} fallback={<Wand2 class="h-3.5 w-3.5 text-primary" />}>
                    <Loader2 class="h-3.5 w-3.5 animate-spin" />
                  </Show>
                  AI 扩写
                </Button>
                <Button
                  size="sm"
                  class="flex-1 rounded-xl text-xs gap-1 bg-gradient-to-r from-primary to-violet-600 text-primary-foreground"
                  disabled={panel().status === "generating"}
                  onClick={() => generateSinglePanel(panel())}
                >
                  <Show
                    when={panel().status === "generating"}
                    fallback={<Sparkles class="h-3.5 w-3.5" />}
                  >
                    <Loader2 class="h-3.5 w-3.5 animate-spin" />
                  </Show>
                  生成此格
                </Button>
              </div>
            </div>
          )}
        </Show>

        {/* 从全局画廊直接选用填充当前分镜 */}
        <div class="space-y-2 border-t pt-3 flex-1">
          <div class="flex items-center justify-between text-xs">
            <span class="font-semibold">作品画廊素材 ({galleryStore.items.length})</span>
            <span class="text-[10px] text-muted-foreground">点击填入当前分镜</span>
          </div>
          <Show
            when={galleryStore.items.length > 0}
            fallback={
              <div class="rounded-xl border border-dashed py-8 text-center text-[11px] text-muted-foreground">
                在 AI 绘图工坊生成作品后可在此直接选用
              </div>
            }
          >
            <div class="grid grid-cols-2 gap-2">
              <For each={galleryStore.items.slice(0, 8)}>
                {(art) => (
                  <button
                    type="button"
                    class="group relative aspect-square overflow-hidden rounded-xl border hover:border-primary transition-all"
                    onClick={() => {
                      const p = selectedPanel();
                      if (p) {
                        setPanelImage(p.id, art.imageUrl);
                        toastStore.success(`已填入分镜 ${p.id.toUpperCase()}`);
                      }
                    }}
                  >
                    <img src={art.imageUrl} alt={art.title} class="h-full w-full object-cover" />
                  </button>
                )}
              </For>
            </div>
          </Show>
        </div>
      </aside>
    </div>
  );
};

export default ComicEditor;
