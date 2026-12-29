import { createSignal, createMemo, Show, Loading, lazy } from "solid-js";
import { createRouter, useLocation } from "@solidjs/router";
import { useTheme } from "./lib/theme";
import Sidebar from "./components/Sidebar";
import { CommandPalette } from "./components/CommandPalette";
import { StudioToaster } from "./components/StudioToaster";
import { routes } from "./routes";
import ChatHomePage from "./components/ChatHomePage";
import { modelStore } from "./lib/store";
import { taskStore } from "./lib/store/task-store";
import { Loader2, Sparkles, Search, Cpu } from "@lucide/solid";
import "./App.css";
import { useI18n } from "@/lib/i18n";

function getPageMeta(pathname: string): { title: string; subtitle: string } {
  if (pathname === "/") return { title: "创作工作台", subtitle: "多模型 API 与多模态工坊总览" };
  if (pathname.startsWith("/studio")) return { title: "AI 绘图工坊", subtitle: "ComfyUI / SD WebUI 专业三栏创作舞台" };
  if (pathname.startsWith("/chat")) return { title: "AI 对话", subtitle: "多模型流式对话与角色预设" };
  if (pathname.startsWith("/models")) return { title: "模型与引擎中心", subtitle: "云端 API、本地网关与 ComfyUI 管理" };
  if (pathname.startsWith("/workflow")) return { title: "可视化工作流", subtitle: "多 Agent 与工具节点编排" };
  if (pathname.startsWith("/novel")) return { title: "小说工坊", subtitle: "世界观设定与长篇创作" };
  if (pathname.startsWith("/comic")) return { title: "漫画分镜", subtitle: "分镜脚本与绘图创作" };
  if (pathname.startsWith("/audio")) return { title: "音频工坊", subtitle: "语音与音频素材制作" };
  if (pathname.startsWith("/video")) return { title: "视频工坊", subtitle: "视频分镜与素材管理" };
  if (pathname.startsWith("/history")) return { title: "对话历史中心", subtitle: "全文检索与 Markdown 导出" };
  if (pathname.startsWith("/settings")) return { title: "系统设置", subtitle: "主题、语言、日志与模块配置" };
  return { title: "Seeker Studio", subtitle: "AI Creative Hub" };
}

function Layout(props: { children?: any }) {
  useTheme();

  const [sidebarMode, setSidebarMode] = createSignal<import("./components/Sidebar").SidebarMode>("expanded");
  const [commandOpen, setCommandOpen] = createSignal(false);
  const isSidebarCollapsed = () => sidebarMode() !== "expanded";

  const [position, setPosition] = createSignal({ x: 20, y: 80 });
  const [isDragging, setIsDragging] = createSignal(false);
  const [dragOffset, setDragOffset] = createSignal({ x: 0, y: 0 });

  const handleMouseDown = (e: MouseEvent) => {
    if (!isSidebarCollapsed()) return;
    const target = e.target as HTMLElement;
    if (target.closest("button")) return;
    if (e.target instanceof Element && (e.target.closest("a") || e.target.closest("input"))) return;

    setIsDragging(true);
    setDragOffset({
      x: e.clientX - position().x,
      y: e.clientY - position().y,
    });
    e.preventDefault();
  };

  const handleMouseMove = (e: MouseEvent) => {
    if (isDragging()) {
      setPosition({
        x: e.clientX - dragOffset().x,
        y: e.clientY - dragOffset().y,
      });
    }
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const location = useLocation();
  const { t } = useI18n();
  const pageMeta = createMemo(() => location.pathname === "/projects"
    ? { title: t("projects.title"), subtitle: t("projects.subtitle") }
    : location.pathname==="/game" ? {title:t("projects.game"),subtitle:t("library.game")}
    : location.pathname==="/ebook" ? {title:t("projects.ebook"),subtitle:t("library.ebook")}
    : getPageMeta(location.pathname));

  // 专业分栏 / 画布类页面采用无内边距沉浸式布局
  const isFullScreenPage = () =>
    location.pathname.startsWith("/studio") ||
    location.pathname.startsWith("/models") ||
    location.pathname.startsWith("/settings") ||
    (location.pathname.startsWith("/chat/") && location.pathname !== "/chat") ||
    (location.pathname.startsWith("/workflow/") && location.pathname !== "/workflow") ||
    (location.pathname.startsWith("/novel/") && location.pathname !== "/novel") ||
    (location.pathname.startsWith("/comic/") && location.pathname !== "/comic") ||
    (location.pathname.startsWith("/audio/") && location.pathname !== "/audio") ||
    (location.pathname.startsWith("/video/") && location.pathname !== "/video");

  const runningTask = createMemo(() => taskStore.tasks().find((t) => t.status === "running"));

  return (
    <div
      class="flex h-screen w-screen overflow-hidden bg-background studio-ambient-bg relative"
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
    >
      {/* 全局柔和极光环境层 */}
      <div class="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div class="studio-aurora-blob absolute -top-36 left-1/4 h-96 w-96 rounded-full bg-primary/10 blur-3xl" />
        <div class="studio-aurora-blob-delayed absolute top-1/3 -right-24 h-80 w-80 rounded-full bg-violet-500/8 blur-3xl" />
      </div>

      <div
        class={`fixed max-sm:contents z-50 transition-all duration-300 ease-out ${
          isSidebarCollapsed() ? "w-auto cursor-move" : "w-64 h-full left-0 top-0 cursor-default"
        }`}
        style={
          isSidebarCollapsed()
            ? {
                left: `${position().x}px`,
                top: `${position().y}px`,
                height: "auto",
                "max-height": "80vh",
              }
            : {}
        }
        onMouseDown={handleMouseDown}
      >
        <Sidebar
          mode={sidebarMode()}
          setMode={setSidebarMode}
          isCollapsed={isSidebarCollapsed}
          onOpenSearch={() => setCommandOpen(true)}
        />
      </div>

      {/* 主内容区域（含顶部全局应用栏） */}
      <div
        class={`relative z-10 flex flex-1 flex-col h-full min-w-0 transition-all duration-300 ease-in-out ${
          isSidebarCollapsed() ? "ml-0" : "sm:ml-64 ml-0"
        }`}
      >
        {/* 全局顶部应用栏 */}
        <header class="h-[3.25rem] shrink-0 border-b bg-card/75 backdrop-blur-md px-5 flex items-center justify-between gap-4 z-30">
          <div class="flex items-center gap-2.5 min-w-0 pl-10 sm:pl-0">
            <h1 class="text-sm font-semibold tracking-tight truncate">{pageMeta().title}</h1>
            <span class="hidden md:inline text-xs text-muted-foreground truncate">
              · {pageMeta().subtitle}
            </span>
          </div>

          <div class="flex items-center gap-2 shrink-0">
            {/* 全局运行中任务胶囊 */}
            <Show when={runningTask()}>
              {(task) => (
                <div class="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-1 text-xs text-primary">
                  <Loader2 class="h-3 w-3 animate-spin" />
                  <span class="font-medium max-w-[160px] truncate">{task().detail || task().label}</span>
                </div>
              )}
            </Show>

            <a
              href="/models"
              class="hidden sm:inline-flex items-center gap-1.5 rounded-full border bg-background/80 px-2.5 py-1 text-xs text-muted-foreground hover:border-primary/40 hover:text-foreground transition-colors"
              title="切换默认大模型"
            >
              <Cpu class="h-3 w-3 text-primary" />
              <span class="max-w-[140px] truncate font-medium text-foreground">
                {modelStore.state.defaultModelId}
              </span>
            </a>

            <a
              href="/studio"
              class="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary/20 transition-colors"
            >
              <Sparkles class="h-3 w-3" />
              <span class="hidden sm:inline">绘图工坊</span>
            </a>

            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              class="inline-flex items-center gap-1.5 rounded-full border bg-background/80 px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
              title="全局快捷指令 (Ctrl+K)"
            >
              <Search class="h-3 w-3" />
              <kbd class="hidden sm:inline font-mono text-[10px]">Ctrl K</kbd>
            </button>
          </div>
        </header>

        <main class="flex-1 min-h-0 overflow-y-auto">
          <Show when={!isFullScreenPage()} fallback={props.children}>
            <div class="mx-auto w-full max-w-6xl px-5 py-6 lg:px-8 lg:py-8">
              {props.children}
            </div>
          </Show>
        </main>
      </div>

      <CommandPalette open={commandOpen} setOpen={setCommandOpen} />
      <StudioToaster />
    </div>
  );
}

const ImageStudioPage = lazy(() => import("./components/ImageStudioPage"));
const ChatSessionPage = lazy(() => import("./routes/chat"));
const HistoryPage = lazy(() => import("./components/HistoryPage"));
const WorkflowEditorPage = lazy(async () => ({
  default: (await import("./components/WorkflowEditorPage")).WorkflowEditorPage,
}));

const appRoutes = [
  ...routes
    .filter((route) => route.path !== "/chat")
    .map((route) => ({
      path: route.path,
      component: route.component,
    })),
  { path: "/studio", component: ImageStudioPage },
  { path: "/chat", component: ChatHomePage },
  { path: "/chat/:sessionId", component: ChatSessionPage },
  { path: "/history", component: HistoryPage },
  { path: "/workflow/:id", component: WorkflowEditorPage },
];

const Router = createRouter({ routes: appRoutes });

function App() {
  return (
    <Router>
      {(props) => (
        <Layout>
          <Loading
            fallback={
              <div class="flex h-64 items-center justify-center text-sm text-muted-foreground">
                正在加载模块...
              </div>
            }
          >
            {props.children}
          </Loading>
        </Layout>
      )}
    </Router>
  );
}

export default App;
