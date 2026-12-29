import { Show, For, createSignal, createMemo } from "solid-js";
import { useLocation, useNavigate } from "@solidjs/router";
import { Button } from "@/components/ui/button";
import {
  Settings,
  Database,
  History,
  GitBranch,
  MessageSquare,
  ChevronLeft,
  ChevronRight,
  Menu,
  X,
  Book,
  Palette,
  Music,
  Film,
  Sparkles,
  Plus,
  Search,
  Sun,
  Moon,
  Home,
} from "lucide-solid";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { useFeatures, type FeatureId } from "@/lib/features";
import { useTheme } from "@/lib/theme";
import { modelStore } from "@/lib/store";
import { galleryStore } from "@/lib/store/gallery-store";
import { toolStore } from "@/lib/tools";
import { useSessions } from "@/lib/solidjs/use-sessions";

interface SidebarItem {
  id: FeatureId | "home" | "studio";
  href: string;
  icon: any;
  label: string;
  badge?: () => string | undefined;
}

interface SidebarGroup {
  title: string;
  items: SidebarItem[];
}

export type SidebarMode = "expanded" | "collapsed" | "minimized";

interface SidebarProps {
  mode: SidebarMode;
  setMode: (mode: SidebarMode) => void;
  isCollapsed: () => boolean;
  onOpenSearch?: () => void;
}

export default function Sidebar(props: SidebarProps) {
  const [isMobileOpen, setIsMobileOpen] = createSignal(false);
  const { t } = useI18n();
  const { isFeatureEnabled } = useFeatures();
  const { resolvedTheme, setTheme } = useTheme();
  const { createSession } = useSessions();
  const location = useLocation();
  const navigate = useNavigate();

  const enabledApiCount = createMemo(() => {
    const llmCount = modelStore.state.providers.filter((p) => p.enabled).length;
    const toolCount =
      (toolStore.state.comfyui.enabled ? 1 : 0) + (toolStore.state.sdWebui.enabled ? 1 : 0);
    return llmCount + toolCount;
  });

  const groups = createMemo<SidebarGroup[]>(() => [
    {
      title: "工作台",
      items: [
        { id: "home", href: "/", icon: Home, label: "创作首页" },
        { id: "chat", href: "/chat", icon: MessageSquare, label: t("app.sidebar.chat") },
        {
          id: "studio",
          href: "/studio",
          icon: Sparkles,
          label: "AI 绘图工坊",
          badge: () => (galleryStore.items.length > 0 ? String(galleryStore.items.length) : undefined),
        },
        { id: "workflow", href: "/workflow", icon: GitBranch, label: t("app.sidebar.workflow") },
      ],
    },
    {
      title: "多模态工坊",
      items: [
        { id: "novel", href: "/novel", icon: Book, label: t("app.sidebar.novel") },
        { id: "comic", href: "/comic", icon: Palette, label: t("app.sidebar.comic") },
        { id: "audio", href: "/audio", icon: Music, label: t("app.sidebar.audio") },
        { id: "video", href: "/video", icon: Film, label: t("app.sidebar.video") },
      ],
    },
    {
      title: "引擎与管理",
      items: [
        {
          id: "models",
          href: "/models",
          icon: Database,
          label: "模型与工具 API",
          badge: () => (enabledApiCount() > 0 ? String(enabledApiCount()) : undefined),
        },
        { id: "history", href: "/history", icon: History, label: t("app.sidebar.history") },
      ],
    },
  ]);

  const filteredGroups = createMemo(() =>
    groups()
      .map((g) => ({
        ...g,
        items: g.items.filter(
          (item) => item.id === "home" || item.id === "studio" || isFeatureEnabled(item.id)
        ),
      }))
      .filter((g) => g.items.length > 0)
  );

  const isActive = (href: string) => {
    if (href === "/") return location.pathname === "/";
    return location.pathname === href || location.pathname.startsWith(`${href}/`);
  };

  const handleNewChat = () => {
    const sid = createSession(modelStore.getDefaultFullModelId());
    setIsMobileOpen(false);
    navigate(`/chat/${sid}`);
  };

  const toggleTheme = () => {
    setTheme(resolvedTheme() === "dark" ? "light" : "dark");
  };

  return (
    <>
      {/* 移动端菜单按钮 */}
      <Button
        variant="outline"
        size="icon"
        class="sm:hidden fixed top-3 left-3 z-50 studio-glass shadow-sm"
        onClick={() => setIsMobileOpen(!isMobileOpen())}
      >
        <Show when={isMobileOpen()} fallback={<Menu class="h-5 w-5" />}>
          <X class="h-5 w-5" />
        </Show>
      </Button>

      {/* 桌面端侧边栏 */}
      <aside
        class={cn(
          "relative transition-all duration-300 ease-in-out border-border",
          props.mode === "minimized"
            ? "w-12 h-12 rounded-full shadow-2xl border bg-gradient-to-br from-primary to-violet-600 text-primary-foreground flex items-center justify-center overflow-hidden cursor-pointer hover:scale-105"
            : props.mode === "collapsed"
            ? "w-16 shadow-xl border studio-glass rounded-2xl overflow-hidden"
            : "w-64 h-screen border-r bg-card/95 backdrop-blur-md",
          "hidden sm:flex sm:flex-col sm:shrink-0"
        )}
        onMouseDown={(e) => {
          if (props.mode === "minimized") {
            const target = e.currentTarget as HTMLElement;
            target.dataset.startX = e.clientX.toString();
            target.dataset.startY = e.clientY.toString();
          }
        }}
        onClick={(e) => {
          if (props.mode === "minimized") {
            e.stopPropagation();
            const target = e.currentTarget as HTMLElement;
            const startX = parseFloat(target.dataset.startX || "0");
            const startY = parseFloat(target.dataset.startY || "0");
            const dist = Math.hypot(e.clientX - startX, e.clientY - startY);
            if (dist < 5) props.setMode("collapsed");
          }
        }}
      >
        <Show
          when={props.mode !== "minimized"}
          fallback={
            <div class="flex items-center justify-center w-full h-full" title="展开导航">
              <Sparkles class="h-5 w-5" />
            </div>
          }
        >
          <div class="flex flex-col h-full p-3 gap-3">
            {/* 品牌头部 */}
            <div
              class={cn(
                "flex items-center px-1",
                props.mode === "collapsed" ? "justify-center" : "justify-between"
              )}
            >
              <a
                href="/"
                class="flex items-center gap-2.5 min-w-0 group"
                title="Seeker AI Studio"
              >
                <div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-violet-500 text-primary-foreground shadow-sm shadow-primary/25 transition-transform group-hover:scale-105">
                  <Sparkles class="h-4 w-4" />
                </div>
                <Show when={props.mode === "expanded"}>
                  <div class="min-w-0">
                    <div class="text-sm font-bold tracking-tight truncate">Seeker Studio</div>
                    <div class="text-[10px] text-muted-foreground leading-none">
                      AI Creative Hub
                    </div>
                  </div>
                </Show>
              </a>

              <Show when={props.mode === "expanded"}>
                <Button
                  variant="ghost"
                  size="icon"
                  class="h-7 w-7 text-muted-foreground hover:text-foreground shrink-0"
                  onClick={() => props.setMode("collapsed")}
                  title="收起侧边栏"
                >
                  <ChevronLeft class="h-4 w-4" />
                </Button>
              </Show>
            </div>

            {/* 新建对话 & Ctrl+K 搜索 */}
            <Show
              when={props.mode === "expanded"}
              fallback={
                <div class="flex flex-col items-center gap-1.5">
                  <Button
                    size="icon"
                    class="h-9 w-9 rounded-xl shadow-sm shadow-primary/20"
                    onClick={handleNewChat}
                    title="新建对话"
                  >
                    <Plus class="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    class="h-8 w-8 rounded-lg text-muted-foreground"
                    onClick={() => props.setMode("expanded")}
                    title="展开侧边栏"
                  >
                    <ChevronRight class="h-4 w-4" />
                  </Button>
                </div>
              }
            >
              <div class="space-y-2">
                <Button
                  class="w-full justify-start gap-2 rounded-xl shadow-sm shadow-primary/20 bg-gradient-to-r from-primary to-violet-600 hover:opacity-95 text-primary-foreground"
                  onClick={handleNewChat}
                >
                  <Plus class="h-4 w-4" />
                  <span>新建 AI 对话</span>
                </Button>

                <button
                  type="button"
                  onClick={() => props.onOpenSearch?.()}
                  class="flex w-full items-center justify-between rounded-xl border bg-muted/45 px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-muted/80 hover:text-foreground"
                >
                  <span class="flex items-center gap-2">
                    <Search class="h-3.5 w-3.5" />
                    快速跳转...
                  </span>
                  <kbd class="rounded border bg-background px-1.5 py-0.5 text-[10px] font-mono">
                    Ctrl K
                  </kbd>
                </button>
              </div>
            </Show>

            {/* 分组导航 */}
            <nav class="flex-1 overflow-y-auto space-y-4 pr-0.5">
              <For each={filteredGroups()}>
                {(group) => (
                  <div class="space-y-1">
                    <Show when={props.mode === "expanded"}>
                      <div class="px-2.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground/75">
                        {group.title}
                      </div>
                    </Show>
                    <For each={group.items}>
                      {(item) => {
                        const Icon = item.icon;
                        const active = () => isActive(item.href);
                        return (
                          <a
                            href={item.href}
                            class={cn(
                              "group relative flex items-center rounded-xl text-sm font-medium transition-all",
                              props.mode === "collapsed"
                                ? "justify-center p-2.5"
                                : "gap-2.5 px-2.5 py-2",
                              active()
                                ? "bg-accent text-accent-foreground shadow-xs"
                                : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                            )}
                            title={props.mode === "collapsed" ? item.label : undefined}
                          >
                            <Show when={active() && props.mode === "expanded"}>
                              <span class="absolute left-0 top-1/2 h-4 w-1 -translate-y-1/2 rounded-r-full bg-primary" />
                            </Show>
                            <Icon
                              class={cn(
                                "h-4 w-4 shrink-0 transition-colors",
                                active() ? "text-primary" : "group-hover:text-foreground"
                              )}
                            />
                            <Show when={props.mode === "expanded"}>
                              <span class="truncate flex-1">{item.label}</span>
                              <Show when={item.badge?.()}>
                                {(b) => (
                                  <span class="rounded-full bg-primary/12 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                                    {b()}
                                  </span>
                                )}
                              </Show>
                            </Show>
                          </a>
                        );
                      }}
                    </For>
                  </div>
                )}
              </For>
            </nav>

            {/* 底部状态与快捷操作 */}
            <div class="border-t pt-2.5 space-y-2">
              <Show when={props.mode === "expanded"}>
                <a
                  href="/models"
                  class="flex items-center justify-between rounded-xl border bg-muted/35 px-2.5 py-2 text-xs transition-colors hover:border-primary/40 hover:bg-muted/60"
                >
                  <div class="min-w-0">
                    <div class="text-[10px] text-muted-foreground">默认模型</div>
                    <div class="font-medium truncate text-foreground">
                      {modelStore.state.defaultModelId}
                    </div>
                  </div>
                  <span class="h-2 w-2 rounded-full bg-emerald-500 shrink-0 shadow-[0_0_8px_rgba(16,185,129,0.7)]" />
                </a>
              </Show>

              <div
                class={cn(
                  "flex items-center gap-1",
                  props.mode === "collapsed" ? "flex-col" : "justify-between"
                )}
              >
                <a
                  href="/settings"
                  class={cn(
                    "flex items-center gap-2 rounded-xl px-2.5 py-2 text-sm font-medium transition-colors flex-1",
                    isActive("/settings")
                      ? "bg-accent text-accent-foreground"
                      : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                    props.mode === "collapsed" && "justify-center px-2"
                  )}
                  title={t("app.sidebar.settings")}
                >
                  <Settings class="h-4 w-4 shrink-0" />
                  <Show when={props.mode === "expanded"}>
                    <span class="truncate">{t("app.sidebar.settings")}</span>
                  </Show>
                </a>

                <Button
                  variant="ghost"
                  size="icon"
                  class="h-8 w-8 rounded-xl text-muted-foreground hover:text-foreground shrink-0"
                  onClick={toggleTheme}
                  title={resolvedTheme() === "dark" ? "切换浅色模式" : "切换深色模式"}
                >
                  <Show when={resolvedTheme() === "dark"} fallback={<Moon class="h-4 w-4" />}>
                    <Sun class="h-4 w-4" />
                  </Show>
                </Button>
              </div>
            </div>
          </div>
        </Show>
      </aside>

      {/* 移动端抽屉 */}
      <Show when={isMobileOpen()}>
        <div
          class="sm:hidden fixed inset-0 z-40 bg-black/50 backdrop-blur-xs"
          onClick={() => setIsMobileOpen(false)}
        >
          <aside
            class="fixed inset-y-0 left-0 z-50 flex w-72 flex-col border-r bg-card p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div class="flex items-center justify-between pb-3 border-b">
              <div class="flex items-center gap-2">
                <div class="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-violet-500 text-primary-foreground">
                  <Sparkles class="h-4 w-4" />
                </div>
                <span class="font-bold">Seeker Studio</span>
              </div>
              <Button variant="ghost" size="icon" onClick={() => setIsMobileOpen(false)}>
                <X class="h-4 w-4" />
              </Button>
            </div>

            <div class="py-3">
              <Button class="w-full gap-2 rounded-xl" onClick={handleNewChat}>
                <Plus class="h-4 w-4" />
                新建 AI 对话
              </Button>
            </div>

            <nav class="flex-1 overflow-y-auto space-y-4">
              <For each={filteredGroups()}>
                {(group) => (
                  <div class="space-y-1">
                    <div class="px-2 text-[11px] font-medium uppercase text-muted-foreground">
                      {group.title}
                    </div>
                    <For each={group.items}>
                      {(item) => {
                        const Icon = item.icon;
                        return (
                          <a
                            href={item.href}
                            onClick={() => setIsMobileOpen(false)}
                            class={cn(
                              "flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium",
                              isActive(item.href)
                                ? "bg-accent text-accent-foreground"
                                : "text-muted-foreground hover:bg-muted"
                            )}
                          >
                            <Icon class="h-4 w-4" />
                            <span>{item.label}</span>
                          </a>
                        );
                      }}
                    </For>
                  </div>
                )}
              </For>
            </nav>

            <div class="border-t pt-3 flex items-center justify-between gap-2">
              <a
                href="/settings"
                onClick={() => setIsMobileOpen(false)}
                class="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted flex-1"
              >
                <Settings class="h-4 w-4" />
                <span>{t("app.sidebar.settings")}</span>
              </a>
              <Button variant="ghost" size="icon" onClick={toggleTheme}>
                <Show when={resolvedTheme() === "dark"} fallback={<Moon class="h-4 w-4" />}>
                  <Sun class="h-4 w-4" />
                </Show>
              </Button>
            </div>
          </aside>
        </div>
      </Show>
    </>
  );
}
