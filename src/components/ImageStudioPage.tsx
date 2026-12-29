/**
 * AI 绘图工坊 (/studio)
 * 专业三栏式沉浸创作体验：
 * 左栏：引擎/模型/画幅可视化/采样参数与 Seed 控制
 * 中栏：大图舞台、AI 中文灵感扩写（LM Studio 等）、风格芯片与正负提示词工作台
 * 右栏：持久化作品画廊（收藏、大图灯箱、一键复用参数、下载 PNG）
 */

import { createSignal, createMemo, For, Show } from "solid-js";
import { onMount } from "@/lib/solid-compat";
import { useNavigate } from "@solidjs/router";
import { useI18n } from "@/lib/i18n";
import { generateText } from "ai";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { modelStore } from "@/lib/store";
import { galleryStore, type GeneratedArtwork } from "@/lib/store/gallery-store";
import { taskStore } from "@/lib/store/task-store";
import { getLanguageModel } from "@/lib/ai";
import { toastStore } from "@/lib/toast";
import {
  toolStore,
  updateComfyUIConfig,
  checkComfyUIHealth,
  getComfyUICheckpoints,
  generateComfyUIImage,
  interruptComfyUI,
  generateSDWebUIImage,
  getSDWebUIModels,
} from "@/lib/tools";
import {
  Sparkles,
  Wand2,
  RefreshCw,
  Loader2,
  Download,
  Heart,
  Trash2,
  Copy,
  RotateCcw,
  Square,
  Dice5,
  Maximize2,
  X,
  Image as ImageIcon,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
} from "@lucide/solid";

const ASPECT_OPTIONS = [
  { id: "1:1", label: "1:1", desc: "方图", width: 1024, height: 1024, box: "w-4 h-4" },
  { id: "3:4", label: "3:4", desc: "人像", width: 896, height: 1152, box: "w-3.5 h-4.5" },
  { id: "4:3", label: "4:3", desc: "漫画", width: 1152, height: 896, box: "w-4.5 h-3.5" },
  { id: "16:9", label: "16:9", desc: "壁纸", width: 1280, height: 720, box: "w-5 h-3" },
  { id: "9:16", label: "9:16", desc: "竖屏", width: 720, height: 1280, box: "w-3 h-5" },
];

const STYLE_PRESETS = [
  {
    name: "二次元厚涂",
    tags: "anime illustration, painterly shading, vibrant colors, crisp lineart, dramatic rim lighting",
  },
  {
    name: "国风赛博",
    tags: "cyberpunk traditional chinese architecture, neon cyan and warm lantern contrast, holographic hanfu details",
  },
  {
    name: "新海诚光影",
    tags: "makoto shinkai style sky, volumetric sunbeams, sparkling clouds, emotional golden hour lighting",
  },
  {
    name: "水墨仙侠",
    tags: "chinese ink wash painting fusion, ethereal mist, flowing silk robes, floating mountains, fantasy realism",
  },
  {
    name: "暗黑幻想",
    tags: "dark fantasy concept art, gothic cathedral, moody chiaroscuro lighting, intricate ornate armor",
  },
  {
    name: "胶片电影",
    tags: "cinematic 35mm film grain, shallow depth of field, anamorphic lens flare, atmospheric bokeh",
  },
];

export default function ImageStudioPage() {
  const navigate = useNavigate();
  const { t } = useI18n();
  const [returnId, setReturnId] = createSignal("");
  let panelId: string | null = null;
  const [attaching, setAttaching] = createSignal(false);

  async function returnArt(art: GeneratedArtwork) {
    const id = returnId();
    if (!id || attaching()) return;
    setAttaching(true);
    try {
      const { creativeStore } = await import("@/lib/store/creative-store");
      await creativeStore.load();
      const response = await fetch(art.imageUrl);
      const image = await response.blob();
      if (!response.ok || !image.size || !image.type.startsWith("image/")) throw Error();
      const file = new File([image], `studio-${art.seed}.${image.type.split("/")[1]}`, {type:image.type});
      const { mapPanels } = await import("@/lib/comic-layout");
      const project = creativeStore.items().find(p=>p.id===id);
      if (!project) throw Error();
      const comic = project.comic && panelId
        ? mapPanels(project.comic, panel => panel.id === panelId
          ? {...panel, asset: project.files.length}
          : panel)
        : project.comic;
      creativeStore.edit(id,{files:[...project.files,file],comic,step:4});
      sessionStorage.setItem("creative-id",id);
      navigate("/projects");
    } catch {
      toastStore.error(t("projects.failed"));
    } finally {setAttaching(false);}
  }
  const [engine, setEngine] = createSignal<"comfyui" | "sd-webui">("comfyui");
  const [models, setModels] = createSignal<string[]>([]);
  const [selectedModel, setSelectedModel] = createSignal(
    toolStore.state.comfyui.defaultCheckpoint || ""
  );
  const [syncing, setSyncing] = createSignal(false);
  const [engineOnline, setEngineOnline] = createSignal<boolean | null>(null);

  // 参数状态
  const [width, setWidth] = createSignal(toolStore.state.comfyui.defaultWidth || 1024);
  const [height, setHeight] = createSignal(toolStore.state.comfyui.defaultHeight || 1024);
  const [steps, setSteps] = createSignal(24);
  const [cfg, setCfg] = createSignal(4.5);
  const [sampler, setSampler] = createSignal("euler");
  const [seed, setSeed] = createSignal(-1);
  const [showNegative, setShowNegative] = createSignal(false);

  // 提示词状态
  const [idea, setIdea] = createSignal("星夜下的未来古巷，手持发光折纸星辰的银发国风赛博少女");
  const [prompt, setPrompt] = createSignal(
    "masterpiece, best quality, newest, absurdres, silver-haired blue-eyed girl in futuristic chinese hanfu streetwear, holding glowing origami stars on ancient tiled rooftop at starry night, neon lantern reflections, cinematic lighting, anime illustration"
  );
  const [negativePrompt, setNegativePrompt] = createSignal(
    "worst quality, low quality, bad anatomy, blurry, watermark, signature, extra fingers, deformed"
  );

  // 生成与展示状态
  const [expanding, setExpanding] = createSignal(false);
  const [generating, setGenerating] = createSignal(false);
  const [statusText, setStatusText] = createSignal("");
  const [activeArtworkId, setActiveArtworkId] = createSignal<string | null>(
    galleryStore.items[0]?.id ?? null
  );
  const [galleryFilter, setGalleryFilter] = createSignal<"all" | "fav">("all");
  const [lightboxUrl, setLightboxUrl] = createSignal<string | null>(null);

  let abortCtrl: AbortController | null = null;

  const activeArtwork = createMemo<GeneratedArtwork | undefined>(() => {
    const id = activeArtworkId();
    if (!id) return galleryStore.items[0];
    return galleryStore.items.find((i) => i.id === id) || galleryStore.items[0];
  });

  const filteredGallery = createMemo(() => {
    if (galleryFilter() === "fav") return galleryStore.items.filter((i) => i.favorite);
    return galleryStore.items;
  });

  async function syncEngineModels() {
    setSyncing(true);
    try {
      if (engine() === "comfyui") {
        const health = await checkComfyUIHealth(toolStore.state.comfyui.baseUrl);
        setEngineOnline(health.healthy);
        if (!health.healthy) {
          toastStore.error("ComfyUI 未连接", health.error);
          return;
        }
        const list = await getComfyUICheckpoints(toolStore.state.comfyui.baseUrl);
        setModels(list);
        if (list.length > 0 && (!selectedModel() || !list.includes(selectedModel()))) {
          const preferred =
            list.find((m) => /anima29b/i.test(m)) ||
            list.find((m) => /z_image_turbo/i.test(m)) ||
            list[0];
          setSelectedModel(preferred);
          updateComfyUIConfig({ defaultCheckpoint: preferred, enabled: true });
        }
        toastStore.success("ComfyUI 已就绪", `已同步 ${list.length} 个模型`);
      } else {
        const list = await getSDWebUIModels(
          toolStore.state.sdWebui.baseUrl,
          toolStore.state.sdWebui.apiKey
        );
        setEngineOnline(true);
        const titles = list.map((m) => m.title);
        setModels(titles);
        if (titles.length > 0) setSelectedModel(titles[0]);
        toastStore.success("SD WebUI 已就绪", `已同步 ${titles.length} 个模型`);
      }
    } catch (e) {
      setEngineOnline(false);
      toastStore.error("引擎同步失败", e instanceof Error ? e.message : String(e));
    } finally {
      setSyncing(false);
    }
  }

  onMount(() => {
    const draft = sessionStorage.getItem("project-image-prompt");
    panelId = sessionStorage.getItem("project-image-panel");
    sessionStorage.removeItem("project-image-panel");
    if (draft) {
      setReturnId(sessionStorage.getItem("creative-id") ?? "");
      setIdea(draft);
      setPrompt(draft);
      sessionStorage.removeItem("project-image-prompt");
    }
    syncEngineModels();
  });

  async function handleExpandIdea() {
    const text = idea().trim();
    if (!text || expanding()) return;
    const fullModelId = modelStore.getDefaultFullModelId();
    const llm = getLanguageModel(fullModelId);
    if (!llm) {
      toastStore.error("未配置可用大模型", "请先在「模型与 API」页面启用 LM Studio 或其他提供商");
      return;
    }

    const taskId = taskStore.start("AI 提示词扩写", fullModelId);
    setExpanding(true);
    try {
      const res = await generateText({
        model: llm,
        instructions:
          "你是顶级 AI 绘画提示词工程师（精通 Anima 2.9B / Flux / Z-Image）。请把用户中文画面描述扩写为高质量英文正向提示词，以 masterpiece, best quality, newest, absurdres 开头，包含主体、服饰、动作、构图、光影与质感。仅输出英文提示词本身，不要任何解释或引号。",
        prompt: text,
        temperature: 0.75,
        maxOutputTokens: 280,
      });
      const out = res.text.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
      if (out) {
        setPrompt(out);
        toastStore.success("提示词扩写完成", `由 ${fullModelId} 生成`);
      }
      taskStore.finish(taskId, "done", "扩写完成");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      toastStore.error("扩写失败", msg);
      taskStore.finish(taskId, "error", msg);
    } finally {
      setExpanding(false);
    }
  }

  function injectStyle(tags: string) {
    setPrompt((prev) => {
      const p = prev.trim();
      if (p.includes(tags)) return p;
      return p ? `${p}, ${tags}` : tags;
    });
    toastStore.info("已注入风格标签");
  }

  async function handleGenerate() {
    const p = prompt().trim();
    if (!p || generating()) return;
    if (engine() === "comfyui" && !selectedModel()) {
      toastStore.error("请选择绘图模型", "请先点击左侧刷新按钮同步 ComfyUI 模型");
      return;
    }

    const actualSeed = seed() >= 0 ? seed() : Math.floor(Math.random() * 2_147_483_647);
    const taskId = taskStore.start("AI 绘图生成中", selectedModel() || engine());
    setGenerating(true);
    setStatusText("正在提交绘图任务...");
    abortCtrl = new AbortController();
    const started = performance.now();

    try {
      let imageUrl = "";
      if (engine() === "comfyui") {
        const res = await generateComfyUIImage(
          toolStore.state.comfyui.baseUrl,
          {
            prompt: p,
            negativePrompt: negativePrompt(),
            checkpoint: selectedModel(),
            width: width(),
            height: height(),
            steps: steps(),
            cfg: cfg(),
            sampler: sampler(),
            seed: actualSeed,
          },
          {
            signal: abortCtrl.signal,
            onStatus: (s) => {
              setStatusText(s);
              taskStore.update(taskId, s);
            },
          }
        );
        if (!res.images[0]?.dataUrl) throw new Error("未收到图片输出");
        imageUrl = res.images[0].dataUrl;
      } else {
        const res = await generateSDWebUIImage(
          toolStore.state.sdWebui.baseUrl,
          {
            prompt: p,
            negative_prompt: negativePrompt(),
            width: width(),
            height: height(),
            steps: steps(),
            cfg_scale: cfg(),
            sampler_name: sampler(),
            seed: actualSeed,
          },
          toolStore.state.sdWebui.apiKey
        );
        if (!res.images[0]) throw new Error("未收到图片输出");
        imageUrl = res.images[0];
      }

      const elapsed = Math.round(performance.now() - started);
      const art = galleryStore.addArtwork({
        title: idea().trim().slice(0, 22) || "AI 绘画作品",
        imageUrl,
        prompt: p,
        negativePrompt: negativePrompt(),
        idea: idea().trim(),
        engine: engine(),
        model: selectedModel() || engine(),
        width: width(),
        height: height(),
        steps: steps(),
        cfg: cfg(),
        seed: actualSeed,
        durationMs: elapsed,
      });
      setActiveArtworkId(art.id);
      toastStore.success("作品生成完成", `耗时 ${(elapsed / 1000).toFixed(1)}s`);
      taskStore.finish(taskId, "done", `完成 (${(elapsed / 1000).toFixed(1)}s)`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      toastStore.error("生成失败", msg);
      taskStore.finish(taskId, "error", msg);
    } finally {
      setGenerating(false);
      setStatusText("");
      abortCtrl = null;
    }
  }

  function handleStop() {
    abortCtrl?.abort();
    if (engine() === "comfyui") {
      interruptComfyUI(toolStore.state.comfyui.baseUrl).catch(() => {});
    }
    setGenerating(false);
    toastStore.info("已中断生成任务");
  }

  function handleReuseParams(art: GeneratedArtwork) {
    if (art.idea) setIdea(art.idea);
    setPrompt(art.prompt);
    if (art.negativePrompt) setNegativePrompt(art.negativePrompt);
    setWidth(art.width);
    setHeight(art.height);
    setSteps(art.steps);
    setCfg(art.cfg);
    setSeed(art.seed);
    if (art.model && models().includes(art.model)) setSelectedModel(art.model);
    toastStore.success("已回填该作品的全部参数与 Seed");
  }

  function handleDownload(art: GeneratedArtwork) {
    const a = document.createElement("a");
    a.href = art.imageUrl;
    a.download = `${art.title.replace(/[\\/:*?"<>|]/g, "_")}_${art.seed}.png`;
    a.click();
    toastStore.success("已开始下载原图");
  }

  return (
    <div class="flex h-[calc(100vh-3.25rem)] w-full overflow-hidden">
      {/* 左栏：引擎与采样参数面板 */}
      <aside class="w-72 shrink-0 border-r bg-card/80 backdrop-blur-md flex flex-col overflow-y-auto p-4 space-y-5">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-2 font-semibold text-sm">
            <SlidersHorizontal class="h-4 w-4 text-primary" />
            <span>生成参数</span>
          </div>
          <span
            class={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${
              engineOnline()
                ? "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                : "bg-muted text-muted-foreground"
            }`}
          >
            <span
              class={`h-1.5 w-1.5 rounded-full ${
                engineOnline() ? "bg-emerald-500" : "bg-muted-foreground/50"
              }`}
            />
            {engineOnline() ? "在线" : "未检测"}
          </span>
        </div>

        {/* 引擎分段切换 */}
        <div class="grid grid-cols-2 gap-1 rounded-xl bg-muted/70 p-1">
          <button
            type="button"
            class={`rounded-lg py-1.5 text-xs font-medium transition-all ${
              engine() === "comfyui"
                ? "bg-card text-foreground shadow-2xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
            onClick={() => {
              setEngine("comfyui");
              syncEngineModels();
            }}
          >
            ComfyUI
          </button>
          <button
            type="button"
            class={`rounded-lg py-1.5 text-xs font-medium transition-all ${
              engine() === "sd-webui"
                ? "bg-card text-foreground shadow-2xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
            onClick={() => {
              setEngine("sd-webui");
              syncEngineModels();
            }}
          >
            SD WebUI
          </button>
        </div>

        {/* 模型选择 */}
        <div class="space-y-1.5">
          <div class="flex items-center justify-between">
            <Label class="text-xs text-muted-foreground">绘图模型</Label>
            <button
              type="button"
              class="inline-flex items-center gap-1 text-[11px] text-primary hover:underline"
              onClick={syncEngineModels}
              disabled={syncing()}
            >
              <RefreshCw class={`h-3 w-3 ${syncing() ? "animate-spin" : ""}`} />
              同步
            </button>
          </div>
          <select
            data-testid="studio-model-select"
            class="flex h-9 w-full rounded-xl border border-input bg-background px-2.5 text-xs outline-none focus:ring-2 focus:ring-primary/30"
            value={selectedModel()}
            onChange={(e) => {
              const v = e.currentTarget.value;
              setSelectedModel(v);
              if (/z_image.*turbo/i.test(v)) {
                setSteps(9);
                setCfg(1.0);
              } else if (/anima/i.test(v)) {
                setSteps(24);
                setCfg(4.5);
              }
            }}
          >
            <Show when={models().length === 0}>
              <option value="">点击上方「同步」获取本地模型</option>
            </Show>
            <For each={models()}>
              {(m) => <option value={m}>{m.replace(/^unet:/, "[UNET] ")}</option>}
            </For>
          </select>
        </div>

        {/* 可视化画幅比例选择 */}
        <div class="space-y-2">
          <div class="flex items-center justify-between text-xs">
            <span class="text-muted-foreground">画幅比例</span>
            <span class="font-mono text-[11px] text-foreground">
              {width()} × {height()}
            </span>
          </div>
          <div class="grid grid-cols-5 gap-1.5">
            <For each={ASPECT_OPTIONS}>
              {(opt) => {
                const active = () => width() === opt.width && height() === opt.height;
                return (
                  <button
                    type="button"
                    class={`flex flex-col items-center justify-center gap-1 rounded-xl border py-2 transition-all ${
                      active()
                        ? "border-primary bg-primary/10 text-primary shadow-2xs"
                        : "bg-background/60 text-muted-foreground hover:border-primary/40"
                    }`}
                    onClick={() => {
                      setWidth(opt.width);
                      setHeight(opt.height);
                    }}
                  >
                    <div
                      class={`rounded-[3px] border-2 ${opt.box} ${
                        active() ? "border-primary bg-primary/20" : "border-current"
                      }`}
                    />
                    <span class="text-[10px] font-medium">{opt.label}</span>
                  </button>
                );
              }}
            </For>
          </div>
        </div>

        {/* 步数与 CFG 滑块 */}
        <div class="space-y-3 pt-1 border-t">
          <div class="space-y-1.5">
            <div class="flex justify-between text-xs">
              <span class="text-muted-foreground">采样步数 (Steps)</span>
              <span class="font-mono font-medium">{steps()}</span>
            </div>
            <input
              type="range"
              min="4"
              max="50"
              step="1"
              class="w-full accent-primary"
              value={steps()}
              onInput={(e) => setSteps(parseInt(e.currentTarget.value, 10))}
            />
          </div>

          <div class="space-y-1.5">
            <div class="flex justify-between text-xs">
              <span class="text-muted-foreground">引导系数 (CFG)</span>
              <span class="font-mono font-medium">{cfg().toFixed(1)}</span>
            </div>
            <input
              type="range"
              min="1"
              max="12"
              step="0.5"
              class="w-full accent-primary"
              value={cfg()}
              onInput={(e) => setCfg(parseFloat(e.currentTarget.value))}
            />
          </div>

          <div class="space-y-1.5">
            <Label class="text-xs text-muted-foreground">采样器</Label>
            <select
              class="flex h-8 w-full rounded-xl border border-input bg-background px-2.5 text-xs"
              value={sampler()}
              onChange={(e) => setSampler(e.currentTarget.value)}
            >
              <option value="euler">euler</option>
              <option value="euler_ancestral">euler_ancestral</option>
              <option value="dpmpp_2m">dpmpp_2m</option>
              <option value="dpmpp_sde">dpmpp_sde</option>
              <option value="res_multistep">res_multistep</option>
            </select>
          </div>

          <div class="space-y-1.5">
            <div class="flex items-center justify-between">
              <Label class="text-xs text-muted-foreground">随机种子 (-1 为随机)</Label>
              <button
                type="button"
                class="text-[11px] text-primary hover:underline inline-flex items-center gap-1"
                onClick={() => setSeed(-1)}
              >
                <Dice5 class="h-3 w-3" />
                随机
              </button>
            </div>
            <Input
              type="number"
              class="h-8 text-xs font-mono rounded-xl"
              value={seed()}
              onInput={(e) => setSeed(parseInt(e.currentTarget.value, 10) || -1)}
            />
          </div>
        </div>
      </aside>

      {/* 中栏：高清预览舞台 + 底部专业提示词工作台 */}
      <section class="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {/* 中央画布舞台 */}
        <div class="flex-1 overflow-y-auto p-5 flex items-center justify-center relative">
          <Show
            when={!generating()}
            fallback={
              <div class="flex flex-col items-center gap-4 text-center studio-fade-up">
                <div class="relative flex h-24 w-24 items-center justify-center rounded-3xl studio-glow-border bg-card shadow-xl">
                  <Loader2 class="h-10 w-10 animate-spin text-primary" />
                </div>
                <div class="space-y-1">
                  <div class="text-sm font-semibold">{statusText() || "正在绘制高清作品..."}</div>
                  <div class="text-xs text-muted-foreground">
                    {selectedModel().replace(/^unet:/, "")} · {width()}×{height()} · {steps()} steps
                  </div>
                </div>
                <Button variant="destructive" size="sm" class="rounded-xl gap-1.5" onClick={handleStop}>
                  <Square class="h-3.5 w-3.5" />
                  中断生成
                </Button>
              </div>
            }
          >
            <Show
              when={activeArtwork()}
              fallback={
                <div class="text-center space-y-3 max-w-md studio-fade-up">
                  <div class="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-gradient-to-br from-primary/20 to-violet-500/20 text-primary">
                    <ImageIcon class="h-8 w-8" />
                  </div>
                  <h2 class="text-lg font-semibold">AI 绘图创作舞台</h2>
                  <p class="text-xs text-muted-foreground leading-relaxed">
                    在下方输入中文灵感，点击「AI 扩写」自动调用 LM Studio 生成英文提示词，再点击「立即生成」即可驱动本地 ComfyUI（Anima 2.9B / Z-Image Turbo）出图。
                  </p>
                </div>
              }
            >
              {(art) => (
                <div class="w-full max-w-2xl space-y-3 studio-fade-up">
                  <div class="group relative overflow-hidden rounded-3xl border bg-card/85 shadow-2xl">
                    <img
                      data-testid="studio-stage-img"
                      src={art().imageUrl}
                      alt={art().title}
                      class="max-h-[52vh] w-full object-contain bg-black/5 dark:bg-black/30 cursor-zoom-in"
                      onClick={() => setLightboxUrl(art().imageUrl)}
                    />
                    {/* 顶部悬浮快捷操作 */}
                    <div class="absolute top-3 right-3 flex items-center gap-1.5 opacity-95">
                      <Button
                        size="icon"
                        variant="secondary"
                        class="h-8 w-8 rounded-xl studio-glass shadow-sm"
                        title="收藏"
                        onClick={() => galleryStore.toggleArtworkFavorite(art().id)}
                      >
                        <Heart
                          class={`h-4 w-4 ${art().favorite ? "fill-rose-500 text-rose-500" : ""}`}
                        />
                      </Button>
                      <Button
                        size="icon"
                        variant="secondary"
                        class="h-8 w-8 rounded-xl studio-glass shadow-sm"
                        title="复用此作品参数"
                        onClick={() => handleReuseParams(art())}
                      >
                        <RotateCcw class="h-4 w-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="secondary"
                        class="h-8 w-8 rounded-xl studio-glass shadow-sm"
                        title="查看大图"
                        onClick={() => setLightboxUrl(art().imageUrl)}
                      >
                        <Maximize2 class="h-4 w-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="secondary"
                        class="h-8 w-8 rounded-xl studio-glass shadow-sm"
                        title="下载 PNG"
                        onClick={() => handleDownload(art())}
                      >
                        <Download class="h-4 w-4" />
                      </Button>
                    </div>
                  </div>

                  {/* 元数据胶囊栏 */}
                  <div class="flex flex-wrap items-center justify-between gap-2 rounded-2xl border bg-card/80 px-4 py-2.5 text-xs">
                    <Show when={returnId()}>
                      <Button disabled={attaching()} onClick={()=>returnArt(art())}>{t("projects.returnArt")}</Button>
                    </Show>
                    <div class="flex flex-wrap items-center gap-1.5">
                      <Badge variant="secondary" class="text-[10px]">
                        {art().model.replace(/^unet:/, "")}
                      </Badge>
                      <Badge variant="outline" class="text-[10px] font-mono">
                        {art().width}×{art().height}
                      </Badge>
                      <Badge variant="outline" class="text-[10px] font-mono">
                        Steps {art().steps} · CFG {art().cfg}
                      </Badge>
                      <Badge variant="outline" class="text-[10px] font-mono">
                        Seed {art().seed}
                      </Badge>
                      <Show when={art().durationMs}>
                        <span class="text-muted-foreground">
                          · {(art().durationMs! / 1000).toFixed(1)}s
                        </span>
                      </Show>
                    </div>
                    <button
                      type="button"
                      class="inline-flex items-center gap-1 text-primary hover:underline"
                      onClick={() => {
                        navigator.clipboard.writeText(art().prompt);
                        toastStore.success("已复制英文提示词");
                      }}
                    >
                      <Copy class="h-3 w-3" />
                      复制 Prompt
                    </button>
                  </div>
                </div>
              )}
            </Show>
          </Show>
        </div>

        {/* 底部提示词创作台 */}
        <div class="border-t bg-card/85 backdrop-blur-md p-4 space-y-2.5">
          {/* 1. 中文灵感 + AI 扩写 */}
          <div class="flex items-center gap-2">
            <Input
              data-testid="studio-idea-input"
              class="h-9 text-xs rounded-xl bg-background/80"
              placeholder="输入中文画面灵感，让大模型一键扩写为专业英文绘图提示词..."
              value={idea()}
              onInput={(e) => setIdea(e.currentTarget.value)}
            />
            <Button
              data-testid="studio-expand-btn"
              size="sm"
              variant="secondary"
              class="h-9 rounded-xl shrink-0 gap-1.5 text-xs"
              disabled={expanding() || !idea().trim()}
              onClick={handleExpandIdea}
            >
              <Show when={expanding()} fallback={<Wand2 class="h-3.5 w-3.5 text-primary" />}>
                <Loader2 class="h-3.5 w-3.5 animate-spin" />
              </Show>
              AI 扩写 ({modelStore.state.defaultModelId})
            </Button>
          </div>

          {/* 风格快捷芯片 */}
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="text-[11px] text-muted-foreground mr-1">风格注入:</span>
            <For each={STYLE_PRESETS}>
              {(st) => (
                <button
                  type="button"
                  class="rounded-full border bg-background/75 px-2.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:border-primary/50 hover:text-primary"
                  onClick={() => injectStyle(st.tags)}
                >
                  + {st.name}
                </button>
              )}
            </For>
          </div>

          {/* 2. 流光正向提示词框 + 生成按钮 */}
          <div
            class="studio-glow-border rounded-2xl border bg-background/95 p-2.5 shadow-sm"
            data-active={generating() ? "true" : "false"}
          >
            <textarea
              data-testid="studio-prompt-input"
              rows={2}
              class="w-full resize-none bg-transparent px-1.5 text-xs leading-relaxed outline-none placeholder:text-muted-foreground"
              placeholder="正向英文提示词... (Ctrl+Enter 立即生成)"
              value={prompt()}
              onInput={(e) => setPrompt(e.currentTarget.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                  e.preventDefault();
                  handleGenerate();
                }
              }}
            />

            <Show when={showNegative()}>
              <div class="mt-2 pt-2 border-t border-border/60">
                <input
                  type="text"
                  class="w-full bg-transparent px-1.5 text-[11px] text-muted-foreground outline-none"
                  placeholder="负向提示词 (Negative Prompt)..."
                  value={negativePrompt()}
                  onInput={(e) => setNegativePrompt(e.currentTarget.value)}
                />
              </div>
            </Show>

            <div class="flex items-center justify-between pt-2 border-t border-border/50 mt-1">
              <button
                type="button"
                class="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground px-1"
                onClick={() => setShowNegative(!showNegative())}
              >
                <Show when={showNegative()} fallback={<ChevronDown class="h-3 w-3" />}>
                  <ChevronUp class="h-3 w-3" />
                </Show>
                负向提示词
              </button>

              <Button
                data-testid="studio-generate-btn"
                size="sm"
                class="rounded-xl gap-1.5 bg-gradient-to-r from-primary to-violet-600 text-primary-foreground shadow-md shadow-primary/25 hover:opacity-95"
                disabled={generating() || !prompt().trim()}
                onClick={handleGenerate}
              >
                <Sparkles class="h-3.5 w-3.5" />
                立即生成
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* 右栏：持久化作品画廊 */}
      <aside class="hidden xl:flex w-64 shrink-0 border-l bg-card/80 backdrop-blur-md flex-col overflow-hidden">
        <div class="p-3.5 border-b flex items-center justify-between">
          <span class="text-xs font-semibold">作品画廊 ({galleryStore.items.length})</span>
          <div class="flex gap-1 rounded-lg bg-muted/70 p-0.5 text-[11px]">
            <button
              type="button"
              class={`rounded-md px-2 py-0.5 ${
                galleryFilter() === "all" ? "bg-card shadow-2xs font-medium" : "text-muted-foreground"
              }`}
              onClick={() => setGalleryFilter("all")}
            >
              全部
            </button>
            <button
              type="button"
              class={`rounded-md px-2 py-0.5 ${
                galleryFilter() === "fav" ? "bg-card shadow-2xs font-medium" : "text-muted-foreground"
              }`}
              onClick={() => setGalleryFilter("fav")}
            >
              收藏
            </button>
          </div>
        </div>

        <div class="flex-1 overflow-y-auto p-3">
          <Show
            when={filteredGallery().length > 0}
            fallback={
              <div class="py-16 text-center text-xs text-muted-foreground">暂无生成作品</div>
            }
          >
            <div class="grid grid-cols-2 gap-2.5">
              <For each={filteredGallery()}>
                {(art) => {
                  const selected = () => activeArtwork()?.id === art.id;
                  return (
                    <div
                      class={`group relative aspect-square overflow-hidden rounded-xl border cursor-pointer transition-all ${
                        selected()
                          ? "ring-2 ring-primary border-primary"
                          : "hover:border-primary/50"
                      }`}
                      onClick={() => setActiveArtworkId(art.id)}
                    >
                      <img src={art.imageUrl} alt={art.title} class="h-full w-full object-cover" />
                      <div class="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent p-1.5 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-between">
                        <span class="text-[10px] text-white truncate">{art.title}</span>
                        <button
                          type="button"
                          class="text-white/80 hover:text-rose-400"
                          onClick={(e) => {
                            e.stopPropagation();
                            galleryStore.removeArtwork(art.id);
                          }}
                        >
                          <Trash2 class="h-3 w-3" />
                        </button>
                      </div>
                      <Show when={art.favorite}>
                        <Heart class="absolute top-1.5 right-1.5 h-3.5 w-3.5 fill-rose-500 text-rose-500 drop-shadow" />
                      </Show>
                    </div>
                  );
                }}
              </For>
            </div>
          </Show>
        </div>
      </aside>

      {/* 全屏灯箱 */}
      <Show when={lightboxUrl()}>
        {(url) => (
          <div
            class="fixed inset-0 z-[130] flex items-center justify-center bg-black/85 backdrop-blur-md p-6"
            onClick={() => setLightboxUrl(null)}
          >
            <Button
              size="icon"
              variant="secondary"
              class="absolute top-5 right-5 rounded-full"
              onClick={() => setLightboxUrl(null)}
            >
              <X class="h-5 w-5" />
            </Button>
            <img
              src={url()}
              alt="Full Preview"
              class="max-h-full max-w-full rounded-2xl shadow-2xl object-contain"
              onClick={(e) => e.stopPropagation()}
            />
          </div>
        )}
      </Show>
    </div>
  );
}
