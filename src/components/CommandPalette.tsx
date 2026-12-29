/**
 * 全局快捷指令面板 (Ctrl+K / Cmd+K)
 */
import { createSignal, createMemo, For, Show, createTrackedEffect } from "solid-js";
import { useNavigate } from "@solidjs/router";
import {
  Search,
  MessageSquare,
  GitBranch,
  Book,
  Palette,
  Music,
  Film,
  Database,
  Settings,
  Sun,
  Moon,
  Plus,
  Sparkles,
} from "@lucide/solid";
import { useTheme } from "@/lib/theme";
import { useSessions } from "@/lib/solidjs/use-sessions";

interface CommandItem {
  id: string;
  label: string;
  subtitle: string;
  group: string;
  icon: any;
  action: () => void;
}

export function CommandPalette(props: {
  open: () => boolean;
  setOpen: (open: boolean) => void;
}) {
  const navigate = useNavigate();
  const { resolvedTheme, setTheme } = useTheme();
  const { createSession } = useSessions();
  const [query, setQuery] = createSignal("");
  const [activeIndex, setActiveIndex] = createSignal(0);
  let inputRef: HTMLInputElement | undefined;

  const commands = createMemo<CommandItem[]>(() => [
    {
      id: "new-chat",
      label: "新建 AI 对话",
      subtitle: "开启一个新的对话会话",
      group: "快捷操作",
      icon: Plus,
      action: () => {
        const sid = createSession("openai:gpt-4.1");
        navigate(`/chat/${sid}`);
      },
    },
    {
      id: "toggle-theme",
      label: resolvedTheme() === "dark" ? "切换到浅色主题" : "切换到深色主题",
      subtitle: "立即切换 Studio 界面外观",
      group: "快捷操作",
      icon: resolvedTheme() === "dark" ? Sun : Moon,
      action: () => setTheme(resolvedTheme() === "dark" ? "light" : "dark"),
    },
    {
      id: "nav-home",
      label: "AI 创作工作台",
      subtitle: "返回首页与快捷入口",
      group: "页面跳转",
      icon: Sparkles,
      action: () => navigate("/"),
    },
    {
      id: "nav-studio",
      label: "AI 绘图工坊",
      subtitle: "三栏沉浸式 ComfyUI / SD WebUI 绘画与作品画廊",
      group: "页面跳转",
      icon: Sparkles,
      action: () => navigate("/studio"),
    },
    {
      id: "nav-chat",
      label: "AI 对话",
      subtitle: "多模型流式对话与问答",
      group: "页面跳转",
      icon: MessageSquare,
      action: () => navigate("/chat"),
    },
    {
      id: "nav-workflow",
      label: "可视化工作流",
      subtitle: "节点式 Agent 编排与执行",
      group: "页面跳转",
      icon: GitBranch,
      action: () => navigate("/workflow"),
    },
    {
      id: "nav-novel",
      label: "小说工坊",
      subtitle: "大纲、人物设定与长篇创作",
      group: "页面跳转",
      icon: Book,
      action: () => navigate("/novel"),
    },
    {
      id: "nav-comic",
      label: "漫画创作",
      subtitle: "分镜脚本与 ComfyUI / API 绘图",
      group: "页面跳转",
      icon: Palette,
      action: () => navigate("/comic"),
    },
    {
      id: "nav-audio",
      label: "音频工坊",
      subtitle: "语音合成与音频项目",
      group: "页面跳转",
      icon: Music,
      action: () => navigate("/audio"),
    },
    {
      id: "nav-video",
      label: "视频工坊",
      subtitle: "分镜与视频创作管理",
      group: "页面跳转",
      icon: Film,
      action: () => navigate("/video"),
    },
    {
      id: "nav-models",
      label: "模型与 ComfyUI 工具中心",
      subtitle: "配置 OpenAI / DeepSeek / Claude / Ollama / ComfyUI",
      group: "引擎与配置",
      icon: Database,
      action: () => navigate("/models"),
    },
    {
      id: "nav-settings",
      label: "系统设置",
      subtitle: "主题、语言、日志与功能模块开关",
      group: "引擎与配置",
      icon: Settings,
      action: () => navigate("/settings"),
    },
  ]);

  const filtered = createMemo(() => {
    const q = query().trim().toLowerCase();
    if (!q) return commands();
    return commands().filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.subtitle.toLowerCase().includes(q) ||
        c.group.toLowerCase().includes(q)
    );
  });

  createTrackedEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        props.setOpen(!props.open());
      } else if (e.key === "Escape" && props.open()) {
        props.setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  createTrackedEffect(() => {
    if (props.open()) {
      setQuery("");
      setActiveIndex(0);
      queueMicrotask(() => inputRef?.focus());
    }
  });

  const runItem = (item: CommandItem) => {
    props.setOpen(false);
    item.action();
  };

  return (
    <Show when={props.open()}>
      <div
        class="fixed inset-0 z-[100] flex items-start justify-center bg-black/45 backdrop-blur-xs pt-[14vh] px-4"
        onClick={() => props.setOpen(false)}
      >
        <div
          class="w-full max-w-lg overflow-hidden rounded-2xl border bg-card shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div class="flex items-center gap-3 border-b px-4 py-3">
            <Search class="h-4 w-4 text-muted-foreground shrink-0" />
            <input
              ref={inputRef}
              type="text"
              class="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              placeholder="搜索功能、工坊或快捷指令..."
              value={query()}
              onInput={(e) => {
                setQuery(e.currentTarget.value);
                setActiveIndex(0);
              }}
              onKeyDown={(e) => {
                const list = filtered();
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActiveIndex((i) => (list.length ? (i + 1) % list.length : 0));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActiveIndex((i) => (list.length ? (i - 1 + list.length) % list.length : 0));
                } else if (e.key === "Enter" && list[activeIndex()]) {
                  e.preventDefault();
                  runItem(list[activeIndex()]);
                }
              }}
            />
            <kbd class="rounded border bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
              ESC
            </kbd>
          </div>

          <div class="max-h-80 overflow-y-auto p-2">
            <Show
              when={filtered().length > 0}
              fallback={
                <div class="py-10 text-center text-sm text-muted-foreground">
                  没有匹配的指令
                </div>
              }
            >
              <For each={filtered()}>
                {(item, idx) => {
                  const Icon = item.icon;
                  const active = () => activeIndex() === idx();
                  return (
                    <button
                      type="button"
                      class={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                        active() ? "bg-accent text-accent-foreground" : "hover:bg-muted/60"
                      }`}
                      onMouseEnter={() => setActiveIndex(idx())}
                      onClick={() => runItem(item)}
                    >
                      <div
                        class={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                          active()
                            ? "bg-primary text-primary-foreground"
                            : "bg-muted text-muted-foreground"
                        }`}
                      >
                        <Icon class="h-4 w-4" />
                      </div>
                      <div class="min-w-0 flex-1">
                        <div class="text-sm font-medium truncate">{item.label}</div>
                        <div class="text-xs text-muted-foreground truncate">{item.subtitle}</div>
                      </div>
                      <span class="text-[10px] text-muted-foreground shrink-0">{item.group}</span>
                    </button>
                  );
                }}
              </For>
            </Show>
          </div>
        </div>
      </div>
    </Show>
  );
}
