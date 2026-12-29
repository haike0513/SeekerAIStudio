/**
 * 系统设置中心 (/settings)
 * 对标 Cursor / Cherry Studio 的 Master-Detail 左右分栏架构：
 * 外观与语言 / 功能模块 / 本地网关与日志 / 数据备份与清理 / 关于
 */

import { createSignal, createMemo, For, Show } from "solid-js";
import { onMount } from "@/lib/solid-compat";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SeekerSwitch } from "@/components/SeekerSwitch";
import StudioIcon from "@/components/StudioIcon";
import { useI18n, type Language } from "@/lib/i18n";
import { useTheme, type Theme } from "@/lib/theme";
import { useFeatures, type FeatureId } from "@/lib/features";
import {
  isTauriRuntime,
  getLogLevel,
  setLogLevel,
  getServerStatus,
  startServer,
  stopServer,
  type LogLevel,
  type ServerStatus,
} from "@/lib/tauri";
import { modelStore } from "@/lib/store";
import { galleryStore } from "@/lib/store/gallery-store";
import { useSessions } from "@/lib/solidjs/use-sessions";
import { toolStore } from "@/lib/tools";
import { toastStore } from "@/lib/toast";
import {
  Palette,
  LayoutGrid,
  Server,
  HardDrive,
  Info,
  Sun,
  Moon,
  Monitor,
  Globe,
  Play,
  Square,
  Copy,
  Download,
  Upload,
  Trash2,
  RotateCcw,
  CheckCircle2,
  Terminal,
} from "@lucide/solid";

type SettingsSection = "appearance" | "features" | "system" | "data" | "about";

const LOG_LEVELS: { value: LogLevel; label: string; desc: string }[] = [
  { value: "error", label: "Error", desc: "仅记录错误" },
  { value: "warn", label: "Warn", desc: "警告与错误" },
  { value: "info", label: "Info", desc: "常规运行日志" },
  { value: "debug", label: "Debug", desc: "开发调试信息" },
  { value: "trace", label: "Trace", desc: "全量底层追踪" },
];

export default function SettingsPage() {
  const { t, locale: language, setLocale: setLanguage } = useI18n();
  const { theme, setTheme } = useTheme();
  const { enabledFeatures, toggleFeature } = useFeatures();
  const { sessions, clearAllSessions } = useSessions();

  const [section, setSection] = createSignal<SettingsSection>("appearance");

  // 桌面端日志与本地网关状态
  const inTauri = isTauriRuntime();
  const [logLevel, setLogLevelState] = createSignal<LogLevel>("info");
  const [logLoading, setLogLoading] = createSignal(false);
  const [serverStatus, setServerStatus] = createSignal<ServerStatus>({
    is_running: false,
    address: null,
  });
  const [serverLoading, setServerLoading] = createSignal(false);

  onMount(() => {
    if (!inTauri) return;
    getLogLevel()
      .then((lvl) => setLogLevelState((lvl.toLowerCase() as LogLevel) || "info"))
      .catch(() => {});
    getServerStatus()
      .then((st) => setServerStatus(st))
      .catch(() => {});
  });

  const navItems: { id: SettingsSection; label: string; icon: any; desc: string }[] = [
    { id: "appearance", label: "外观与语言", icon: Palette, desc: "主题配色与界面语言" },
    { id: "features", label: "功能模块", icon: LayoutGrid, desc: "按需启停工坊入口" },
    { id: "system", label: "网关与日志", icon: Server, desc: "内置 API 服务与日志级别" },
    { id: "data", label: "数据与备份", icon: HardDrive, desc: "导出恢复与存储清理" },
    { id: "about", label: "关于应用", icon: Info, desc: "版本与架构信息" },
  ];

  const featureModules = createMemo<
    { id: FeatureId; name: string; description: string; badge: string }[]
  >(() => [
    {
      id: "chat",
      name: t("app.settings.features.chat"),
      description: t("app.settings.features.chatDescription"),
      badge: "核心",
    },
    {
      id: "workflow",
      name: t("app.settings.features.workflow"),
      description: t("app.settings.features.workflowDescription"),
      badge: "Agent",
    },
    {
      id: "novel",
      name: t("app.settings.features.novel"),
      description: t("app.settings.features.novelDescription"),
      badge: "创作",
    },
    {
      id: "comic",
      name: t("app.settings.features.comic"),
      description: t("app.settings.features.comicDescription"),
      badge: "绘图",
    },
    {
      id: "audio",
      name: t("app.settings.features.audio"),
      description: t("app.settings.features.audioDescription"),
      badge: "音频",
    },
    {
      id: "video",
      name: t("app.settings.features.video"),
      description: t("app.settings.features.videoDescription"),
      badge: "视频",
    },
    {id:"game",name:t("projects.game"),description:t("library.game"),badge:"HTML"},
    {id:"ebook",name:t("projects.ebook"),description:t("library.ebook"),badge:"EPUB"},
    {
      id: "models",
      name: t("app.settings.features.models"),
      description: t("app.settings.features.modelsDescription"),
      badge: "引擎",
    },
    {
      id: "history",
      name: t("app.settings.features.history"),
      description: t("app.settings.features.historyDescription"),
      badge: "记录",
    },
  ]);

  async function handleChangeLogLevel(level: LogLevel) {
    setLogLevelState(level);
    if (!inTauri) {
      toastStore.info("仅桌面端生效", "当前为浏览器预览模式");
      return;
    }
    setLogLoading(true);
    try {
      await setLogLevel(level);
      toastStore.success("日志级别已更新", level.toUpperCase());
    } catch (e) {
      toastStore.error("更新日志级别失败", String(e));
    } finally {
      setLogLoading(false);
    }
  }

  async function handleToggleServer() {
    if (!inTauri) {
      toastStore.info("仅 Tauri 桌面端支持内置 Axum 网关");
      return;
    }
    setServerLoading(true);
    try {
      const next = serverStatus().is_running ? await stopServer() : await startServer();
      setServerStatus(next);
      toastStore.success(next.is_running ? "本地 API 网关已启动" : "本地 API 网关已停止");
    } catch (e) {
      toastStore.error("操作失败", String(e));
    } finally {
      setServerLoading(false);
    }
  }

  function handleExportBackup() {
    const payload = {
      exportedAt: new Date().toISOString(),
      version: "2.0",
      theme: theme(),
      language: language(),
      features: enabledFeatures(),
      models: modelStore.state,
      tools: toolStore.state,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `seeker-studio-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toastStore.success("配置备份已导出", "包含模型 API、ComfyUI 与界面偏好");
  }

  function handleImportBackup(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result));
        if (data.theme) setTheme(data.theme);
        if (data.language) setLanguage(data.language);
        toastStore.success("配置已导入", "刷新页面后全部配置将完全生效");
      } catch {
        toastStore.error("导入失败", "无效的 JSON 备份文件");
      }
    };
    reader.readAsText(file);
    input.value = "";
  }

  return (
    <div class="flex h-[calc(100vh-3.25rem)] w-full overflow-hidden">
      {/* 左侧分类导航 */}
      <aside class="w-60 shrink-0 border-r bg-card/80 backdrop-blur-md p-3 space-y-1 overflow-y-auto">
        <div class="px-2.5 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          偏好设置
        </div>
        <For each={navItems}>
          {(item) => {
            const Icon = item.icon;
            const active = () => section() === item.id;
            return (
              <button
                type="button"
                class={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition-all ${
                  active()
                    ? "bg-accent text-accent-foreground shadow-2xs"
                    : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                }`}
                onClick={() => setSection(item.id)}
              >
                <Icon class={`h-4 w-4 shrink-0 ${active() ? "text-primary" : ""}`} />
                <div class="min-w-0">
                  <div class="text-xs font-semibold truncate">{item.label}</div>
                  <div class="text-[10px] text-muted-foreground truncate">{item.desc}</div>
                </div>
              </button>
            );
          }}
        </For>
      </aside>

      {/* 右侧聚焦设置详情 */}
      <section class="flex-1 overflow-y-auto p-6 lg:p-8">
        <div class="mx-auto max-w-3xl space-y-6 studio-fade-up">
          {/* 1. 外观与语言 */}
          <Show when={section() === "appearance"}>
            <div class="pb-4 border-b">
              <h2 class="text-xl font-bold">外观与语言</h2>
              <p class="text-xs text-muted-foreground mt-1">
                自定义 Seeker Studio 的明暗主题与显示语言
              </p>
            </div>

            {/* 可视化主题选择卡片 */}
            <div class="rounded-2xl border bg-card/85 p-5 space-y-4">
              <div>
                <h3 class="text-sm font-semibold">界面主题</h3>
                <p class="text-xs text-muted-foreground">即时切换浅色、深色或自动跟随系统</p>
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {(
                  [
                    {
                      id: "light" as Theme,
                      label: "浅色模式",
                      icon: Sun,
                      previewBg: "bg-slate-100",
                      previewCard: "bg-white border-slate-200",
                    },
                    {
                      id: "dark" as Theme,
                      label: "深色模式",
                      icon: Moon,
                      previewBg: "bg-slate-950",
                      previewCard: "bg-slate-900 border-slate-800",
                    },
                    {
                      id: "auto" as Theme,
                      label: "跟随系统",
                      icon: Monitor,
                      previewBg: "bg-gradient-to-r from-slate-100 to-slate-900",
                      previewCard: "bg-white/80 dark:bg-slate-900/80 border-slate-300/60",
                    },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = () => theme() === item.id;
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        setTheme(item.id);
                        toastStore.success(`已切换为${item.label}`);
                      }}
                      class={`group rounded-2xl border p-3 text-left transition-all ${
                        active()
                          ? "border-primary ring-2 ring-primary/20 bg-accent/40"
                          : "hover:border-primary/40 bg-background/60"
                      }`}
                    >
                      <div class={`h-16 rounded-xl p-2 mb-3 border ${item.previewBg}`}>
                        <div class={`h-full w-full rounded-lg border p-1.5 flex gap-1.5 ${item.previewCard}`}>
                          <div class="w-4 rounded bg-primary/30" />
                          <div class="flex-1 space-y-1">
                            <div class="h-2 w-2/3 rounded bg-primary/50" />
                            <div class="h-1.5 w-1/2 rounded bg-muted-foreground/30" />
                          </div>
                        </div>
                      </div>
                      <div class="flex items-center justify-between text-xs font-medium">
                        <span class="inline-flex items-center gap-1.5">
                          <Icon class="h-3.5 w-3.5 text-primary" />
                          {item.label}
                        </span>
                        <Show when={active()}>
                          <CheckCircle2 class="h-3.5 w-3.5 text-primary" />
                        </Show>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 语言选择 */}
            <div class="rounded-2xl border bg-card/85 p-5 space-y-4">
              <div class="flex items-center gap-2">
                <Globe class="h-4 w-4 text-primary" />
                <div>
                  <h3 class="text-sm font-semibold">界面语言</h3>
                  <p class="text-xs text-muted-foreground">选择应用菜单与提示文本的显示语言</p>
                </div>
              </div>
              <div class="grid grid-cols-3 gap-2.5">
                {(
                  [
                    { code: "zh-CN" as Language, label: "简体中文", sub: "Chinese" },
                    { code: "en-US" as Language, label: "English", sub: "US" },
                    { code: "ja-JP" as Language, label: "日本語", sub: "Japanese" },
                  ] as const
                ).map((lang) => {
                  const active = () => language() === lang.code;
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        setLanguage(lang.code);
                        toastStore.success("语言已切换", lang.label);
                      }}
                      class={`rounded-xl border px-3 py-2.5 text-left transition-all ${
                        active()
                          ? "border-primary bg-primary/10 text-primary font-semibold"
                          : "bg-background/60 hover:border-primary/40"
                      }`}
                    >
                      <div class="text-xs">{lang.label}</div>
                      <div class="text-[10px] text-muted-foreground">{lang.sub}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </Show>

          {/* 2. 功能模块开关 */}
          <Show when={section() === "features"}>
            <div class="pb-4 border-b">
              <h2 class="text-xl font-bold">功能模块管理</h2>
              <p class="text-xs text-muted-foreground mt-1">
                按需启用或隐藏侧边栏的创作工坊，让工作区更专注清爽
              </p>
            </div>

            <div class="rounded-2xl border bg-card/85 divide-y">
              <For each={featureModules()}>
                {(mod) => (
                  <div class="flex items-center justify-between gap-4 px-5 py-3.5">
                    <div class="min-w-0">
                      <div class="flex items-center gap-2">
                        <span class="text-sm font-medium">{mod.name}</span>
                        <Badge variant="secondary" class="text-[10px]">
                          {mod.badge}
                        </Badge>
                      </div>
                      <p class="text-xs text-muted-foreground mt-0.5">{mod.description}</p>
                    </div>
                    <SeekerSwitch
                      checked={enabledFeatures()[mod.id] ?? true}
                      onCheckedChange={(checked) => {
                        toggleFeature(mod.id, checked);
                        toastStore.info(`${mod.name}已${checked ? "启用" : "隐藏"}`);
                      }}
                    />
                  </div>
                )}
              </For>
            </div>
          </Show>

          {/* 3. 本地网关与日志 */}
          <Show when={section() === "system"}>
            <div class="pb-4 border-b flex items-center justify-between">
              <div>
                <h2 class="text-xl font-bold">内置网关与日志</h2>
                <p class="text-xs text-muted-foreground mt-1">
                  管理 Rust 后端本地 Axum HTTP 服务与动态 tracing 日志级别
                </p>
              </div>
              <Badge variant={inTauri ? "default" : "secondary"} class="text-xs">
                {inTauri ? "Tauri 3 桌面运行时" : "浏览器预览模式"}
              </Badge>
            </div>

            <div class="rounded-2xl border bg-card/85 p-5 space-y-4">
              <div class="flex items-center justify-between">
                <div class="space-y-0.5">
                  <div class="flex items-center gap-2">
                    <h3 class="text-sm font-semibold">内置 Axum API 服务</h3>
                    <span
                      class={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        serverStatus().is_running
                          ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                          : "bg-muted text-muted-foreground"
                      }`}
                    >
                      <span
                        class={`h-1.5 w-1.5 rounded-full ${
                          serverStatus().is_running ? "bg-emerald-500" : "bg-muted-foreground/40"
                        }`}
                      />
                      {serverStatus().is_running ? "运行中" : "已停止"}
                    </span>
                  </div>
                  <p class="text-xs text-muted-foreground">
                    提供本地健康检查与扩展 Webhook 接入端口（默认 `http://127.0.0.1:8080`）
                  </p>
                </div>

                <Button
                  size="sm"
                  variant={serverStatus().is_running ? "destructive" : "default"}
                  class="rounded-xl gap-1.5"
                  disabled={serverLoading()}
                  onClick={handleToggleServer}
                >
                  <Show when={serverStatus().is_running} fallback={<Play class="h-3.5 w-3.5" />}>
                    <Square class="h-3.5 w-3.5" />
                  </Show>
                  {serverStatus().is_running ? "停止服务" : "启动服务"}
                </Button>
              </div>

              <Show when={serverStatus().address}>
                {(addr) => (
                  <div class="flex items-center justify-between rounded-xl border bg-muted/40 px-3 py-2 text-xs font-mono">
                    <span>{addr()}</span>
                    <button
                      type="button"
                      class="inline-flex items-center gap-1 text-primary hover:underline"
                      onClick={() => {
                        navigator.clipboard.writeText(addr());
                        toastStore.success("已复制服务地址");
                      }}
                    >
                      <Copy class="h-3 w-3" />
                      复制
                    </button>
                  </div>
                )}
              </Show>
            </div>

            <div class="rounded-2xl border bg-card/85 p-5 space-y-4">
              <div class="flex items-center gap-2">
                <Terminal class="h-4 w-4 text-primary" />
                <div>
                  <h3 class="text-sm font-semibold">Rust 后端日志级别</h3>
                  <p class="text-xs text-muted-foreground">实时热重载 `tracing` 日志过滤级别，无需重启</p>
                </div>
              </div>

              <div class="grid grid-cols-5 gap-2">
                <For each={LOG_LEVELS}>
                  {(lvl) => {
                    const active = () => logLevel() === lvl.value;
                    return (
                      <button
                        type="button"
                        disabled={logLoading()}
                        onClick={() => handleChangeLogLevel(lvl.value)}
                        class={`rounded-xl border px-2.5 py-2 text-center transition-all ${
                          active()
                            ? "border-primary bg-primary/10 text-primary font-semibold"
                            : "bg-background/60 hover:border-primary/40"
                        }`}
                      >
                        <div class="text-xs">{lvl.label}</div>
                        <div class="text-[10px] text-muted-foreground mt-0.5 truncate">{lvl.desc}</div>
                      </button>
                    );
                  }}
                </For>
              </div>
            </div>
          </Show>

          {/* 4. 数据与备份 */}
          <Show when={section() === "data"}>
            <div class="pb-4 border-b">
              <h2 class="text-xl font-bold">数据与存储管理</h2>
              <p class="text-xs text-muted-foreground mt-1">
                导出配置备份，或按类别安全清理本地对话与画廊缓存
              </p>
            </div>

            {/* 本地存储概览 */}
            <div class="grid grid-cols-3 gap-3">
              <div class="rounded-2xl border bg-card/85 p-4">
                <div class="text-xs text-muted-foreground">已保存对话</div>
                <div class="text-2xl font-bold mt-1">{sessions().length}</div>
              </div>
              <div class="rounded-2xl border bg-card/85 p-4">
                <div class="text-xs text-muted-foreground">画廊作品</div>
                <div class="text-2xl font-bold mt-1">{galleryStore.items.length}</div>
              </div>
              <div class="rounded-2xl border bg-card/85 p-4">
                <div class="text-xs text-muted-foreground">已配置提供商</div>
                <div class="text-2xl font-bold mt-1">{modelStore.state.providers.length}</div>
              </div>
            </div>

            <div class="rounded-2xl border bg-card/85 p-5 space-y-4">
              <h3 class="text-sm font-semibold">配置导出与恢复</h3>
              <div class="flex flex-wrap gap-3">
                <Button variant="outline" class="rounded-xl gap-1.5" onClick={handleExportBackup}>
                  <Download class="h-4 w-4" />
                  导出配置备份 (.json)
                </Button>
                <label class="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border bg-background px-4 py-2 text-sm font-medium hover:bg-muted/60 transition-colors">
                  <Upload class="h-4 w-4" />
                  导入配置备份
                  <input type="file" accept=".json" class="hidden" onChange={handleImportBackup} />
                </label>
              </div>
            </div>

            <div class="rounded-2xl border border-destructive/30 bg-destructive/5 p-5 space-y-3">
              <h3 class="text-sm font-semibold text-destructive">清理与重置</h3>
              <div class="flex flex-wrap gap-2.5">
                <Button
                  size="sm"
                  variant="outline"
                  class="rounded-xl text-destructive border-destructive/30 hover:bg-destructive/10 gap-1.5"
                  onClick={() => {
                    clearAllSessions();
                    toastStore.info("已清空全部对话历史");
                  }}
                >
                  <Trash2 class="h-3.5 w-3.5" />
                  清空对话历史
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  class="rounded-xl text-destructive border-destructive/30 hover:bg-destructive/10 gap-1.5"
                  onClick={() => {
                    galleryStore.clearGallery();
                    toastStore.info("已清空画廊作品记录");
                  }}
                >
                  <Trash2 class="h-3.5 w-3.5" />
                  清空画廊记录
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  class="rounded-xl text-destructive border-destructive/30 hover:bg-destructive/10 gap-1.5"
                  onClick={() => {
                    modelStore.resetToDefaults();
                    toastStore.info("已重置模型提供商为默认列表");
                  }}
                >
                  <RotateCcw class="h-3.5 w-3.5" />
                  重置模型配置
                </Button>
              </div>
            </div>
          </Show>

          {/* 5. 关于应用 */}
          <Show when={section() === "about"}>
            <div class="rounded-3xl border bg-card/85 p-6 space-y-5">
              <div class="flex items-center gap-4">
                <StudioIcon class="size-14 drop-shadow-md" />
                <div>
                  <h2 class="text-xl font-bold">Seeker AI Studio</h2>
                  <p class="text-xs text-muted-foreground mt-0.5">
                    现代化多模态 AI 桌面创作工作台 · 全面 API 化架构
                  </p>
                </div>
              </div>

              <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t">
                <div class="rounded-xl border bg-background/70 p-3">
                  <div class="text-[10px] text-muted-foreground">桌面框架</div>
                  <div class="text-xs font-semibold mt-0.5">Tauri 3 Alpha</div>
                </div>
                <div class="rounded-xl border bg-background/70 p-3">
                  <div class="text-[10px] text-muted-foreground">前端引擎</div>
                  <div class="text-xs font-semibold mt-0.5">SolidJS 2.0</div>
                </div>
                <div class="rounded-xl border bg-background/70 p-3">
                  <div class="text-[10px] text-muted-foreground">AI 接口层</div>
                  <div class="text-xs font-semibold mt-0.5">AI SDK v7</div>
                </div>
                <div class="rounded-xl border bg-background/70 p-3">
                  <div class="text-[10px] text-muted-foreground">构建工具</div>
                  <div class="text-xs font-semibold mt-0.5">Vite 8 + TW 4</div>
                </div>
              </div>
            </div>
          </Show>
        </div>
      </section>
    </div>
  );
}
