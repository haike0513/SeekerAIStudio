import { createSignal, For, Show, createMemo } from "solid-js";
import { useNavigate } from "@solidjs/router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/lib/i18n";
import { toastStore } from "@/lib/toast";
import {
  Plus,
  Search,
  Trash2,
  Edit2,
  Calendar,
  GitBranch,
  Sparkles,
  Copy,
  Wand2,
  Code2,
  BookOpen,
  Image as ImageIcon,
} from "@lucide/solid";

export interface WorkflowMetadata {
  id: string;
  name: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
  nodeCount?: number;
  edgeCount?: number;
}

const STORAGE_KEY = "workflows_metadata";

const WORKFLOW_TEMPLATES = [
  {
    id: "tpl-comfy-comic",
    name: "故事分镜 → ComfyUI 自动出图流",
    description: "输入剧情梗概，自动拆解分镜、扩写英文绘图提示词并对接图像生成节点",
    icon: ImageIcon,
    badge: "ComfyUI",
    color: "text-pink-500",
    nodes: [
      { id: "1", type: "input", position: { x: 60, y: 120 }, data: { label: "剧情梗概输入" } },
      { id: "2", type: "agent", position: { x: 320, y: 120 }, data: { label: "分镜提示词扩写 Agent", systemPrompt: "将中文剧情转为 ComfyUI 高质量英文提示词" } },
      { id: "3", type: "imageGen", position: { x: 600, y: 120 }, data: { label: "ComfyUI 图像生成" } },
      { id: "4", type: "output", position: { x: 860, y: 120 }, data: { label: "成图输出" } },
    ],
    edges: [
      { id: "e1-2", source: "1", target: "2" },
      { id: "e2-3", source: "2", target: "3" },
      { id: "e3-4", source: "3", target: "4" },
    ],
  },
  {
    id: "tpl-novel-pipeline",
    name: "爆款小说章节创作流水线",
    description: "大纲拆解 → 角色冲突检查 → 正文流式撰写 → 文风润色输出",
    icon: BookOpen,
    badge: "写作",
    color: "text-amber-500",
    nodes: [
      { id: "1", type: "input", position: { x: 60, y: 120 }, data: { label: "章节核心设定" } },
      { id: "2", type: "agent", position: { x: 320, y: 80 }, data: { label: "大纲与爽点策划" } },
      { id: "3", type: "agent", position: { x: 580, y: 140 }, data: { label: "正文扩写与润色" } },
      { id: "4", type: "output", position: { x: 840, y: 120 }, data: { label: "最终章节" } },
    ],
    edges: [
      { id: "e1-2", source: "1", target: "2" },
      { id: "e2-3", source: "2", target: "3" },
      { id: "e3-4", source: "3", target: "4" },
    ],
  },
  {
    id: "tpl-code-review",
    name: "自动化代码审查与重构 Agent",
    description: "静态风险诊断 → 性能瓶颈分析 → 生成重构补丁与单元测试",
    icon: Code2,
    badge: "工程",
    color: "text-indigo-500",
    nodes: [
      { id: "1", type: "input", position: { x: 60, y: 120 }, data: { label: "源代码片段" } },
      { id: "2", type: "agent", position: { x: 330, y: 120 }, data: { label: "架构与安全审查 Agent" } },
      { id: "3", type: "output", position: { x: 620, y: 120 }, data: { label: "重构方案输出" } },
    ],
    edges: [
      { id: "e1-2", source: "1", target: "2" },
      { id: "e2-3", source: "2", target: "3" },
    ],
  },
];

export default function WorkflowListPage() {
  const { t } = useI18n();
  const navigate = useNavigate();

  const [workflows, setWorkflows] = createSignal<WorkflowMetadata[]>([]);
  const [searchQuery, setSearchQuery] = createSignal("");

  const loadWorkflows = () => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) setWorkflows(JSON.parse(stored));
    } catch (error) {
      console.error("加载工作流列表失败:", error);
    }
  };
  loadWorkflows();

  const saveWorkflows = (list: WorkflowMetadata[]) => {
    setWorkflows(list);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  };

  const filteredWorkflows = createMemo(() => {
    const query = searchQuery().toLowerCase().trim();
    if (!query) return workflows();
    return workflows().filter(
      (w) =>
        w.name.toLowerCase().includes(query) ||
        w.description?.toLowerCase().includes(query)
    );
  });

  const handleCreateWorkflow = () => {
    const newId = `workflow-${Date.now()}`;
    const now = new Date().toISOString();
    const newWorkflow: WorkflowMetadata = {
      id: newId,
      name: "未命名工作流",
      description: "空白节点编排画布",
      createdAt: now,
      updatedAt: now,
      nodeCount: 0,
      edgeCount: 0,
    };
    saveWorkflows([newWorkflow, ...workflows()]);
    toastStore.success("已创建空白工作流");
    navigate(`/workflow/${newId}`);
  };

  const handleUseTemplate = (tpl: (typeof WORKFLOW_TEMPLATES)[number]) => {
    const newId = `workflow-${Date.now()}`;
    const now = new Date().toISOString();
    const meta: WorkflowMetadata = {
      id: newId,
      name: tpl.name,
      description: tpl.description,
      createdAt: now,
      updatedAt: now,
      nodeCount: tpl.nodes.length,
      edgeCount: tpl.edges.length,
    };
    saveWorkflows([meta, ...workflows()]);
    localStorage.setItem(
      `workflow_${newId}`,
      JSON.stringify({ nodes: tpl.nodes, edges: tpl.edges })
    );
    toastStore.success(`已从模板创建「${tpl.name}」`);
    navigate(`/workflow/${newId}`);
  };

  const handleDeleteWorkflow = (id: string) => {
    saveWorkflows(workflows().filter((w) => w.id !== id));
    localStorage.removeItem(`workflow_${id}`);
    toastStore.info("已删除工作流");
  };

  return (
    <div class="space-y-8 pb-10 studio-page-enter">
      {/* 头部 */}
      <div class="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 class="text-2xl font-bold tracking-tight sm:text-3xl">{t("workflow.title")}</h1>
          <p class="text-sm text-muted-foreground mt-1">
            拖拽式多 Agent 与工具节点编排，支持从精品模板一键克隆。
          </p>
        </div>
        <Button
          onClick={handleCreateWorkflow}
          class="rounded-xl bg-gradient-to-r from-primary to-violet-600 text-primary-foreground shadow-sm shadow-primary/25 gap-1.5"
        >
          <Plus class="h-4 w-4" />
          新建工作流
        </Button>
      </div>

      {/* 精品模板推荐 */}
      <section class="space-y-3">
        <div class="flex items-center gap-2">
          <Wand2 class="h-4 w-4 text-primary" />
          <h2 class="text-base font-semibold">快捷模板库</h2>
          <Badge variant="secondary" class="text-[10px]">
            一键创建
          </Badge>
        </div>
        <div class="grid grid-cols-1 gap-4 md:grid-cols-3">
          <For each={WORKFLOW_TEMPLATES}>
            {(tpl) => {
              const Icon = tpl.icon;
              return (
                <div class="group rounded-2xl border bg-card/85 p-5 studio-card-hover studio-shine flex flex-col justify-between gap-4">
                  <div class="space-y-2.5">
                    <div class="flex items-center justify-between">
                      <div class="flex h-9 w-9 items-center justify-center rounded-xl border bg-background shadow-2xs">
                        <Icon class={`h-4 w-4 ${tpl.color}`} />
                      </div>
                      <Badge variant="outline" class="text-[10px]">
                        {tpl.badge} · {tpl.nodes.length} 节点
                      </Badge>
                    </div>
                    <div class="font-semibold text-sm">{tpl.name}</div>
                    <p class="text-xs text-muted-foreground leading-relaxed">{tpl.description}</p>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    class="w-full rounded-xl gap-1.5"
                    onClick={() => handleUseTemplate(tpl)}
                  >
                    <Copy class="h-3.5 w-3.5" />
                    使用此模板
                  </Button>
                </div>
              );
            }}
          </For>
        </div>
      </section>

      {/* 我的工作流 */}
      <section class="space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-2">
            <GitBranch class="h-4 w-4 text-primary" />
            <h2 class="text-base font-semibold">我的工作流 ({workflows().length})</h2>
          </div>
          <div class="relative w-full sm:w-72">
            <Search class="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              class="pl-9 rounded-xl bg-card/85"
              placeholder="搜索工作流..."
              value={searchQuery()}
              onInput={(e) => setSearchQuery(e.currentTarget.value)}
            />
          </div>
        </div>

        <Show
          when={filteredWorkflows().length > 0}
          fallback={
            <div class="rounded-3xl border border-dashed bg-card/55 py-14 text-center space-y-2">
              <Sparkles class="mx-auto h-7 w-7 text-primary/70" />
              <div class="text-sm font-medium">还没有创建工作流</div>
              <p class="text-xs text-muted-foreground">
                可以从上方模板一键开始，或点击右上角创建空白画布
              </p>
            </div>
          }
        >
          <div class="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            <For each={filteredWorkflows()}>
              {(wf) => (
                <Card class="rounded-2xl studio-card-hover flex flex-col justify-between">
                  <CardHeader class="pb-3">
                    <div class="flex items-start justify-between gap-2">
                      <CardTitle class="text-base truncate">{wf.name}</CardTitle>
                      <Badge variant="secondary" class="text-[10px] shrink-0">
                        {wf.nodeCount || 0} 节点
                      </Badge>
                    </div>
                    <CardDescription class="line-clamp-2 text-xs">
                      {wf.description || "暂无描述"}
                    </CardDescription>
                  </CardHeader>
                  <CardContent class="flex items-center justify-between border-t pt-3 text-xs text-muted-foreground">
                    <span class="inline-flex items-center gap-1">
                      <Calendar class="h-3 w-3" />
                      {new Date(wf.updatedAt).toLocaleDateString("zh-CN")}
                    </span>
                    <div class="flex items-center gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        class="h-7 w-7 rounded-lg text-destructive hover:text-destructive"
                        onClick={() => handleDeleteWorkflow(wf.id)}
                      >
                        <Trash2 class="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        class="h-7 rounded-lg gap-1 text-xs"
                        onClick={() => navigate(`/workflow/${wf.id}`)}
                      >
                        <Edit2 class="h-3 w-3" />
                        编辑
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )}
            </For>
          </div>
        </Show>
      </section>
    </div>
  );
}
