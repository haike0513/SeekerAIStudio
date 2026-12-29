/**
 * Seeker AI Studio 创作工作台首页
 * 集成了聚焦式对话输入、快捷模型/工具状态栏、多模态创作工坊入口与最近会话续聊
 */

import { createSignal, createMemo, For, Show } from "solid-js";
import { useNavigate } from "@solidjs/router";
import { useI18n } from "@/lib/i18n";
import { useFeatures, type FeatureId } from "@/lib/features";
import { useSessions } from "@/lib/solidjs/use-sessions";
import { modelStore, setDefaultModel } from "@/lib/store";
import { galleryStore } from "@/lib/store/gallery-store";
import { toolStore } from "@/lib/tools";
import { AI_ROLES } from "@/lib/ai/roles";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Sparkles,
  Send,
  Book,
  Palette,
  Music,
  Film,
  GitBranch,
  BookOpen,
  Gamepad2,
  Folders,
  ArrowUpRight,
  Clock,
  Cpu,
  Wand2,
  MessageSquare,
} from "@lucide/solid";

const QUICK_PROMPTS = [
  {
    title: "构思赛博朋克短篇大纲",
    prompt: "帮我构思一个 2000 字赛博朋克题材悬疑短篇小说的大纲，包含主角设定、核心冲突和三幕反转。",
    tag: "写作",
  },
  {
    title: "生成 ComfyUI 动漫分镜提示词",
    prompt: "帮我把「雨夜霓虹街角，撑着透明伞的银发少女回眸」扩写为高质量的 ComfyUI 英文正向与负向提示词。",
    tag: "绘图",
  },
  {
    title: "设计多 Agent 自动化工作流",
    prompt: "帮我设计一个「热点选题 → 资料提炼 → 分镜脚本 → 视觉提示词」的 4 节点 AI Agent 工作流方案。",
    tag: "工作流",
  },
  {
    title: "优化 TypeScript / Rust 代码",
    prompt: "请作为资深全栈工程师，帮我审阅并重构一段异步流式处理代码，指出潜在并发与内存问题。",
    tag: "编程",
  },
];

const WORKSHOPS = [
  {
    id: "studio",
    href: "/studio",
    title: "AI 绘图工坊",
    description: "三栏沉浸式绘画舞台，支持 LM Studio 扩写 + ComfyUI (Anima 2.9B / Z-Image) 实时出图与画廊",
    icon: Sparkles,
    gradient: "from-pink-500/18 via-violet-500/10 to-transparent",
    iconColor: "text-pink-500",
    badge: "ComfyUI",
  },
  {
    id: "novel",
    href: "/novel",
    title: "小说工坊",
    description: "世界观设定、角色卡片、章节大纲与长篇 AI 续写",
    icon: Book,
    gradient: "from-amber-500/15 via-orange-500/10 to-transparent",
    iconColor: "text-amber-500",
    badge: "长文本",
  },
  {
    id: "workflow",
    href: "/workflow",
    title: "可视化工作流",
    description: "拖拽式 Agent 节点编排，串联提示词、条件分支与工具接口",
    icon: GitBranch,
    gradient: "from-indigo-500/15 via-violet-500/10 to-transparent",
    iconColor: "text-indigo-500",
    badge: "Agent",
  },
  {
    id: "comic",
    href: "/comic",
    title: "漫画分镜",
    description: "分镜排版结合 ComfyUI / SD WebUI / 云端图像 API 生成",
    icon: Palette,
    gradient: "from-rose-500/15 via-pink-500/10 to-transparent",
    iconColor: "text-rose-500",
    badge: "分镜",
  },
  {
    id: "audio",
    href: "/audio",
    title: "音频工坊",
    description: "配音合成、音频素材整理与有声内容制作",
    icon: Music,
    gradient: "from-emerald-500/15 via-teal-500/10 to-transparent",
    iconColor: "text-emerald-500",
    badge: "音频",
  },
  {
    id: "video",
    href: "/video",
    title: "视频工坊",
    description: "视频分镜规划、脚本拆解与镜头素材管理",
    icon: Film,
    gradient: "from-sky-500/15 via-cyan-500/10 to-transparent",
    iconColor: "text-sky-500",
    badge: "视频",
  },
];

export default function ChatHomePage() {
  const navigate = useNavigate();
  const {t}=useI18n();
  const {isFeatureEnabled}=useFeatures();
  const workshops=createMemo(()=>[
    {id:"projects",href:"/projects",title:t("projects.title"),description:t("projects.subtitle"),icon:Folders,gradient:"from-primary/15 to-transparent",iconColor:"text-primary",badge:"ZIP"},
    ...WORKSHOPS,
    {id:"game",href:"/game",title:t("projects.game"),description:t("library.game"),icon:Gamepad2,gradient:"from-violet-500/15 to-transparent",iconColor:"text-violet-500",badge:"HTML"},
    {id:"ebook",href:"/ebook",title:t("projects.ebook"),description:t("library.ebook"),icon:BookOpen,gradient:"from-orange-500/15 to-transparent",iconColor:"text-orange-500",badge:"EPUB"}
  ].filter(w=>w.id==="projects"||w.id==="studio"||isFeatureEnabled(w.id as FeatureId)));
  const { sessions, createSession } = useSessions();
  const [input, setInput] = createSignal("");
  const [selectedRole, setSelectedRole] = createSignal("general");

  const availableModels = createMemo(() => modelStore.getAllAvailableModels());
  const currentFullModel = createMemo(() => modelStore.getDefaultFullModelId());

  const recentSessions = createMemo(() =>
    [...sessions()]
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      .slice(0, 4)
  );

  const handleSubmit = (text?: string) => {
    const content = (text ?? input()).trim();
    if (!content) return;

    const title = content.slice(0, 24) + (content.length > 24 ? "..." : "");
    const sid = createSession(currentFullModel(), selectedRole());
    setInput("");
    navigate(
      `/chat/${sid}?initialMessage=${encodeURIComponent(content)}&role=${encodeURIComponent(selectedRole())}&title=${encodeURIComponent(title)}`
    );
  };

  return (
    <div class="space-y-8 pb-10 studio-page-enter">
      {/* 顶部实时引擎状态条 */}
      <div class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card/75 px-4 py-2.5 backdrop-blur-md">
        <div class="flex flex-wrap items-center gap-2 text-xs">
          <span class="inline-flex items-center gap-1.5 font-medium text-foreground">
            <Cpu class="h-3.5 w-3.5 text-primary" />
            当前引擎
          </span>
          <select
            class="h-7 rounded-lg border bg-background px-2 text-xs font-medium text-foreground outline-none focus:ring-2 focus:ring-primary/40"
            value={currentFullModel()}
            onChange={(e) => {
              const parsed = modelStore.parseFullModelId(e.currentTarget.value);
              if (parsed) setDefaultModel(parsed.providerId, parsed.modelId);
            }}
          >
            <For each={availableModels()}>
              {(item) => (
                <option value={item.fullId}>
                  {item.providerName} · {item.model.name}
                </option>
              )}
            </For>
          </select>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <a
            href="/models"
            class="inline-flex items-center gap-1.5 rounded-full border bg-background/80 px-2.5 py-1 text-xs transition-colors hover:border-primary/40"
          >
            <span
              class={`h-1.5 w-1.5 rounded-full ${
                toolStore.state.comfyui.enabled ? "bg-emerald-500" : "bg-muted-foreground/40"
              }`}
            />
            <span>ComfyUI</span>
          </a>
          <a
            href="/models"
            class="inline-flex items-center gap-1.5 rounded-full border bg-background/80 px-2.5 py-1 text-xs transition-colors hover:border-primary/40"
          >
            <span
              class={`h-1.5 w-1.5 rounded-full ${
                toolStore.state.sdWebui.enabled ? "bg-emerald-500" : "bg-muted-foreground/40"
              }`}
            />
            <span>SD WebUI</span>
          </a>
          <a
            href="/models"
            class="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary/20"
          >
            配置 API
            <ArrowUpRight class="h-3 w-3" />
          </a>
        </div>
      </div>

      {/* Hero 对话启动区 */}
      <section class="relative overflow-hidden rounded-3xl border bg-card/85 p-6 md:p-10 shadow-sm backdrop-blur-md">
        <div class="pointer-events-none absolute -top-24 left-1/2 h-56 w-[420px] -translate-x-1/2 rounded-full bg-primary/15 blur-3xl" />

        <div class="relative mx-auto max-w-3xl space-y-6 text-center">
          <div class="inline-flex items-center gap-1.5 rounded-full border bg-background/80 px-3 py-1 text-xs font-medium text-muted-foreground shadow-2xs">
            <Sparkles class="h-3.5 w-3.5 text-primary" />
            <span>多模型 API · ComfyUI 绘图 · 多模态创作工坊</span>
          </div>

          <div class="space-y-2">
            <h1 class="text-3xl font-bold tracking-tight sm:text-4xl bg-gradient-to-r from-foreground via-foreground to-primary bg-clip-text">
              今天想创作什么？
            </h1>
            <p class="text-sm text-muted-foreground sm:text-base">
              输入你的灵感开始流式对话，或直接进入下方小说、漫画、工作流等专业工坊。
            </p>
          </div>

          {/* 角色快捷选择胶囊 */}
          <div class="flex flex-wrap items-center justify-center gap-1.5">
            <For each={AI_ROLES.slice(0, 5)}>
              {(role) => (
                <button
                  type="button"
                  onClick={() => setSelectedRole(role.id)}
                  class={`rounded-full px-3 py-1 text-xs font-medium transition-all ${
                    selectedRole() === role.id
                      ? "bg-primary text-primary-foreground shadow-sm shadow-primary/30 scale-105"
                      : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  {role.name}
                </button>
              )}
            </For>
          </div>

          {/* 聚焦流光对话输入框 */}
          <div class="studio-glow-border rounded-2xl border bg-background/95 p-3 text-left shadow-xl shadow-primary/10">
            <textarea
              rows={3}
              class="w-full resize-none bg-transparent px-2 py-1 text-sm leading-relaxed outline-none placeholder:text-muted-foreground"
              placeholder="向 AI 提问、构思故事、编写代码或生成 ComfyUI 提示词... (Enter 发送，Shift+Enter 换行)"
              value={input()}
              onInput={(e) => setInput(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
            />
            <div class="flex items-center justify-between pt-2 border-t border-border/60">
              <div class="flex items-center gap-2 text-xs text-muted-foreground px-1">
                <Wand2 class="h-3.5 w-3.5 text-primary" />
                <span>按 Ctrl+K 可随时全局跳转工坊</span>
              </div>
              <Button
                size="sm"
                class="rounded-xl gap-1.5 bg-gradient-to-r from-primary to-violet-600 text-primary-foreground shadow-sm shadow-primary/25 hover:opacity-95"
                disabled={!input().trim()}
                onClick={() => handleSubmit()}
              >
                <span>开始对话</span>
                <Send class="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          {/* 快捷提示词芯片 */}
          <div class="flex flex-wrap items-center justify-center gap-2 pt-1">
            <For each={QUICK_PROMPTS}>
              {(item) => (
                <button
                  type="button"
                  onClick={() => handleSubmit(item.prompt)}
                  class="inline-flex items-center gap-1.5 rounded-full border bg-background/75 px-3 py-1.5 text-xs text-muted-foreground transition-all hover:border-primary/40 hover:bg-accent/60 hover:text-foreground"
                >
                  <span class="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                    {item.tag}
                  </span>
                  <span>{item.title}</span>
                </button>
              )}
            </For>
          </div>
        </div>
      </section>

      {/* 多模态创作工坊矩阵 */}
      <section class="space-y-3">
        <div class="flex items-center justify-between">
          <div>
            <h2 class="text-lg font-semibold tracking-tight">创作工坊</h2>
            <p class="text-xs text-muted-foreground">按创作场景选择专属工具与工作区</p>
          </div>
        </div>

        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <For each={workshops()}>
            {(w) => {
              const Icon = w.icon;
              return (
                <a
                  href={w.href}
                  class={`group relative overflow-hidden rounded-2xl border bg-card p-5 studio-card-hover studio-shine block`}
                >
                  <div
                    class={`pointer-events-none absolute inset-0 bg-gradient-to-br ${w.gradient} opacity-75 transition-opacity group-hover:opacity-100`}
                  />
                  <div class="relative flex flex-col gap-3">
                    <div class="flex items-center justify-between">
                      <div class="flex h-10 w-10 items-center justify-center rounded-xl border bg-background/90 shadow-2xs">
                        <Icon class={`h-5 w-5 ${w.iconColor}`} />
                      </div>
                      <Badge variant="secondary" class="text-[10px] font-medium">
                        {w.badge}
                      </Badge>
                    </div>
                    <div class="space-y-1">
                      <div class="flex items-center gap-1 font-semibold text-foreground">
                        <span>{w.title}</span>
                        <ArrowUpRight class="h-3.5 w-3.5 opacity-0 -translate-x-1 transition-all group-hover:opacity-100 group-hover:translate-x-0 text-primary" />
                      </div>
                      <p class="text-xs leading-relaxed text-muted-foreground">{w.description}</p>
                    </div>
                  </div>
                </a>
              );
            }}
          </For>
        </div>
      </section>

      {/* 最近作品画廊 */}
      <Show when={galleryStore.items.length > 0}>
        <section class="space-y-3">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2">
              <Sparkles class="h-4 w-4 text-pink-500" />
              <h2 class="text-base font-semibold tracking-tight">最近绘画作品</h2>
            </div>
            <a href="/studio" class="text-xs text-primary hover:underline">
              进入绘图工坊
            </a>
          </div>

          <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <For each={galleryStore.items.slice(0, 4)}>
              {(art) => (
                <a
                  href="/studio"
                  class="group relative aspect-square overflow-hidden rounded-2xl border bg-card studio-card-hover block"
                >
                  <img
                    src={art.imageUrl}
                    alt={art.title}
                    class="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  <div class="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent p-3 text-white">
                    <div class="text-xs font-medium truncate">{art.title}</div>
                    <div class="text-[10px] text-white/75 truncate">
                      {art.model.replace(/^unet:/, "")}
                    </div>
                  </div>
                </a>
              )}
            </For>
          </div>
        </section>
      </Show>

      {/* 最近会话快速继续 */}
      <Show when={recentSessions().length > 0}>
        <section class="space-y-3">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2">
              <Clock class="h-4 w-4 text-muted-foreground" />
              <h2 class="text-base font-semibold tracking-tight">最近对话</h2>
            </div>
            <a href="/chat" class="text-xs text-primary hover:underline">
              查看全部
            </a>
          </div>

          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <For each={recentSessions()}>
              {(session) => (
                <a
                  href={`/chat/${session.id}`}
                  class="group rounded-2xl border bg-card/85 p-4 studio-card-hover flex flex-col justify-between gap-2"
                >
                  <div class="flex items-start gap-2">
                    <MessageSquare class="h-4 w-4 text-primary shrink-0 mt-0.5" />
                    <span class="text-sm font-medium line-clamp-2 group-hover:text-primary transition-colors">
                      {session.title || "未命名对话"}
                    </span>
                  </div>
                  <div class="text-[11px] text-muted-foreground">
                    {session.messageCount} 条消息
                  </div>
                </a>
              )}
            </For>
          </div>
        </section>
      </Show>
    </div>
  );
}
