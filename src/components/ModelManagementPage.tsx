/**
 * 模型与引擎配置中心 (/models)
 * 对标 Cherry Studio 的 Master-Detail 左右分栏架构：
 * 左栏：搜索 + 云端大模型 / 本地网关 / 图像工具引擎分组列表
 * 右栏：聚焦当前选中引擎的完整配置、测速、模型同步与状态监控
 */

import { createSignal, createMemo, Show, For } from "solid-js";
import { useNavigate } from "@solidjs/router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { SeekerSwitch } from "@/components/SeekerSwitch";
import { OllamaManager } from "@/components/OllamaManager";
import { toastStore } from "@/lib/toast";
import {
  Search,
  Globe,
  Server,
  Sparkles,
  Image as ImageIcon,
  Plus,
  Trash2,
  Plug,
  RefreshCw,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  Star,
  ArrowUpRight,
  Square,
} from "@lucide/solid";
import {
  modelStore,
  updateProvider,
  addCustomModel,
  removeCustomModel,
  addProvider,
  removeProvider,
  setDefaultModel,
  setProviderModels,
  type ProviderConfig,
  type ProviderType,
} from "@/lib/store";
import {
  clearProviderCache,
  validateProviderConfig,
  fetchOpenAICompatibleModels,
} from "@/lib/ai";
import {
  toolStore,
  updateComfyUIConfig,
  updateSDWebUIConfig,
  checkComfyUIHealth,
  getComfyUICheckpoints,
  getComfyUILoras,
  interruptComfyUI,
  checkSDWebUIHealth,
  getSDWebUIModels,
  type ComfyUISystemStats,
  type SDWebUIModel,
} from "@/lib/tools";

type SelectedKey = string | "__comfyui__" | "__sdwebui__" | "__add_custom__";

export default function ModelManagementPage() {
  const navigate = useNavigate();
  const [search, setSearch] = createSignal("");
  const [selectedId, setSelectedId] = createSignal<SelectedKey>("lmstudio");
  const [showKey, setShowKey] = createSignal(false);
  const [customModelInput, setCustomModelInput] = createSignal("");

  // 测试与同步状态
  const [testing, setTesting] = createSignal(false);
  const [syncing, setSyncing] = createSignal(false);
  const [statusMap, setStatusMap] = createSignal<
    Record<string, { ok: boolean; message: string }>
  >({});

  // 新增自定义提供商表单
  const [newName, setNewName] = createSignal("");
  const [newBaseUrl, setNewBaseUrl] = createSignal("");
  const [newApiKey, setNewApiKey] = createSignal("");
  const [newType, setNewType] = createSignal<ProviderType>("openai-compatible");

  // ComfyUI 状态
  const [comfyStats, setComfyStats] = createSignal<ComfyUISystemStats | null>(null);
  const [comfyCheckpoints, setComfyCheckpoints] = createSignal<string[]>([]);
  const [comfyLoras, setComfyLoras] = createSignal<string[]>([]);

  // SD WebUI 状态
  const [sdModels, setSdModels] = createSignal<SDWebUIModel[]>([]);

  const cloudProviders = createMemo(() =>
    modelStore.state.providers.filter(
      (p) => !p.isLocal && p.name.toLowerCase().includes(search().trim().toLowerCase())
    )
  );
  const localProviders = createMemo(() =>
    modelStore.state.providers.filter(
      (p) => p.isLocal && p.name.toLowerCase().includes(search().trim().toLowerCase())
    )
  );

  const selectedProvider = createMemo<ProviderConfig | undefined>(() => {
    const id = selectedId();
    if (id.startsWith("__")) return undefined;
    return modelStore.state.providers.find((p) => p.id === id);
  });

  async function handleTest(provider: ProviderConfig) {
    setTesting(true);
    clearProviderCache(provider.id);
    const res = await validateProviderConfig(provider);
    setTesting(false);
    const message = res.valid
      ? `连接正常${res.latencyMs !== undefined ? ` (${res.latencyMs}ms)` : ""}`
      : res.error || "连接失败";
    setStatusMap((prev) => ({ ...prev, [provider.id]: { ok: res.valid, message } }));
    if (res.valid) toastStore.success(provider.name, message);
    else toastStore.error(`${provider.name} 连接失败`, message);
  }

  async function handleSync(provider: ProviderConfig) {
    if (!provider.baseUrl) return;
    setSyncing(true);
    try {
      const ids = await fetchOpenAICompatibleModels(provider.baseUrl, provider.apiKey);
      if (ids.length > 0) {
        const existingMap = new Map(provider.models.map((m) => [m.id, m]));
        const merged = ids.slice(0, 80).map(
          (id) => existingMap.get(id) || { id, name: id, capabilities: ["chat" as const] }
        );
        setProviderModels(provider.id, merged);
        setStatusMap((prev) => ({
          ...prev,
          [provider.id]: { ok: true, message: `已同步 ${ids.length} 个模型` },
        }));
        toastStore.success("同步成功", `获取了 ${ids.length} 个模型`);
      } else {
        setStatusMap((prev) => ({
          ...prev,
          [provider.id]: { ok: false, message: "未获取到模型列表" },
        }));
        toastStore.error("未获取到模型列表", "请检查服务地址或 API Key");
      }
    } finally {
      setSyncing(false);
    }
  }

  async function handleCheckComfyUI() {
    setSyncing(true);
    try {
      const res = await checkComfyUIHealth(toolStore.state.comfyui.baseUrl);
      if (res.healthy) {
        setComfyStats(res.stats || null);
        const [ckpts, loras] = await Promise.all([
          getComfyUICheckpoints(toolStore.state.comfyui.baseUrl).catch(() => []),
          getComfyUILoras(toolStore.state.comfyui.baseUrl).catch(() => []),
        ]);
        setComfyCheckpoints(ckpts);
        setComfyLoras(loras);
        if (!toolStore.state.comfyui.defaultCheckpoint && ckpts.length > 0) {
          const pref =
            ckpts.find((c) => /anima29b/i.test(c)) ||
            ckpts.find((c) => /z_image_turbo/i.test(c)) ||
            ckpts[0];
          updateComfyUIConfig({ defaultCheckpoint: pref });
        }
        const msg = `在线 · ${ckpts.length} 个模型 / ${loras.length} 个 LoRA`;
        setStatusMap((prev) => ({ ...prev, __comfyui__: { ok: true, message: msg } }));
        toastStore.success("ComfyUI 连接成功", msg);
      } else {
        const msg = res.error || "无法连接 ComfyUI";
        setStatusMap((prev) => ({ ...prev, __comfyui__: { ok: false, message: msg } }));
        toastStore.error("ComfyUI 连接失败", msg);
      }
    } finally {
      setSyncing(false);
    }
  }

  async function handleCheckSDWebUI() {
    setSyncing(true);
    try {
      const cfg = toolStore.state.sdWebui;
      const res = await checkSDWebUIHealth(cfg.baseUrl, cfg.apiKey);
      if (res.healthy) {
        const list = await getSDWebUIModels(cfg.baseUrl, cfg.apiKey).catch(() => []);
        setSdModels(list);
        const msg = `在线 · 已加载 ${list.length} 个模型`;
        setStatusMap((prev) => ({ ...prev, __sdwebui__: { ok: true, message: msg } }));
        toastStore.success("SD WebUI 连接成功", msg);
      } else {
        const msg = res.error || "无法连接 SD WebUI";
        setStatusMap((prev) => ({ ...prev, __sdwebui__: { ok: false, message: msg } }));
        toastStore.error("SD WebUI 连接失败", msg);
      }
    } finally {
      setSyncing(false);
    }
  }

  function handleCreateCustomProvider() {
    const name = newName().trim();
    const baseUrl = newBaseUrl().trim();
    if (!name || !baseUrl) return;
    const id = `custom-${Date.now()}`;
    addProvider({
      id,
      name,
      type: newType(),
      baseUrl,
      apiKey: newApiKey().trim(),
      enabled: true,
      isLocal: baseUrl.includes("localhost") || baseUrl.includes("127.0.0.1"),
      models: [],
      customModels: [],
    });
    setNewName("");
    setNewBaseUrl("");
    setNewApiKey("");
    setSelectedId(id);
    toastStore.success("已添加自定义网关", name);
  }

  return (
    <div class="flex h-[calc(100vh-3.25rem)] w-full overflow-hidden">
      {/* 左侧 Master 分栏列表 */}
      <aside class="w-64 shrink-0 border-r bg-card/80 backdrop-blur-md flex flex-col overflow-hidden">
        <div class="p-3 border-b space-y-2.5">
          <div class="relative">
            <Search class="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              class="h-8 pl-8 text-xs rounded-xl bg-background/80"
              placeholder="搜索模型提供商或工具..."
              value={search()}
              onInput={(e) => setSearch(e.currentTarget.value)}
            />
          </div>
        </div>

        <div class="flex-1 overflow-y-auto p-2.5 space-y-4">
          {/* 本地推理网关 */}
          <Show when={localProviders().length > 0}>
            <div class="space-y-1">
              <div class="px-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                本地大模型网关
              </div>
              <For each={localProviders()}>
                {(p) => {
                  const active = () => selectedId() === p.id;
                  return (
                    <button
                      type="button"
                      class={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs transition-all ${
                        active()
                          ? "bg-accent text-accent-foreground font-semibold shadow-2xs"
                          : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                      }`}
                      onClick={() => {
                        setSelectedId(p.id);
                        setShowKey(false);
                      }}
                    >
                      <span class="flex items-center gap-2 min-w-0">
                        <Server class={`h-3.5 w-3.5 shrink-0 ${active() ? "text-primary" : ""}`} />
                        <span class="truncate">{p.name}</span>
                      </span>
                      <span
                        class={`h-2 w-2 rounded-full shrink-0 ${
                          p.enabled ? "bg-emerald-500" : "bg-muted-foreground/30"
                        }`}
                      />
                    </button>
                  );
                }}
              </For>
            </div>
          </Show>

          {/* 图像与创作工具引擎 */}
          <div class="space-y-1">
            <div class="px-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              图像与工具库引擎
            </div>
            <button
              type="button"
              class={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs transition-all ${
                selectedId() === "__comfyui__"
                  ? "bg-accent text-accent-foreground font-semibold shadow-2xs"
                  : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
              }`}
              onClick={() => setSelectedId("__comfyui__")}
            >
              <span class="flex items-center gap-2">
                <Sparkles class="h-3.5 w-3.5 text-pink-500" />
                <span>ComfyUI</span>
              </span>
              <span
                class={`h-2 w-2 rounded-full ${
                  toolStore.state.comfyui.enabled ? "bg-emerald-500" : "bg-muted-foreground/30"
                }`}
              />
            </button>
            <button
              type="button"
              class={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs transition-all ${
                selectedId() === "__sdwebui__"
                  ? "bg-accent text-accent-foreground font-semibold shadow-2xs"
                  : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
              }`}
              onClick={() => setSelectedId("__sdwebui__")}
            >
              <span class="flex items-center gap-2">
                <ImageIcon class="h-3.5 w-3.5 text-amber-500" />
                <span>SD WebUI / Forge</span>
              </span>
              <span
                class={`h-2 w-2 rounded-full ${
                  toolStore.state.sdWebui.enabled ? "bg-emerald-500" : "bg-muted-foreground/30"
                }`}
              />
            </button>
          </div>

          {/* 云端大模型 API */}
          <Show when={cloudProviders().length > 0}>
            <div class="space-y-1">
              <div class="px-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                云端大模型 API
              </div>
              <For each={cloudProviders()}>
                {(p) => {
                  const active = () => selectedId() === p.id;
                  return (
                    <button
                      type="button"
                      class={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs transition-all ${
                        active()
                          ? "bg-accent text-accent-foreground font-semibold shadow-2xs"
                          : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                      }`}
                      onClick={() => {
                        setSelectedId(p.id);
                        setShowKey(false);
                      }}
                    >
                      <span class="flex items-center gap-2 min-w-0">
                        <Globe class={`h-3.5 w-3.5 shrink-0 ${active() ? "text-primary" : ""}`} />
                        <span class="truncate">{p.name}</span>
                      </span>
                      <span
                        class={`h-2 w-2 rounded-full shrink-0 ${
                          p.enabled ? "bg-emerald-500" : "bg-muted-foreground/30"
                        }`}
                      />
                    </button>
                  );
                }}
              </For>
            </div>
          </Show>
        </div>

        <div class="p-2.5 border-t">
          <Button
            variant={selectedId() === "__add_custom__" ? "default" : "outline"}
            size="sm"
            class="w-full rounded-xl text-xs gap-1.5"
            onClick={() => setSelectedId("__add_custom__")}
          >
            <Plus class="h-3.5 w-3.5" />
            添加自定义网关
          </Button>
        </div>
      </aside>

      {/* 右侧 Detail 详情配置区 */}
      <section class="flex-1 overflow-y-auto p-6 lg:p-8">
        <div class="mx-auto max-w-3xl space-y-6 studio-fade-up">
          {/* A. 大模型提供商配置详情 */}
          <Show when={selectedProvider()}>
            {(provider) => {
              const st = () => statusMap()[provider().id];
              const isCustom = () => provider().id.startsWith("custom-");

              return (
                <>
                  <div class="flex items-center justify-between pb-4 border-b">
                    <div class="flex items-center gap-3">
                      <div class="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/12 text-primary">
                        {provider().isLocal ? (
                          <Server class="h-5 w-5" />
                        ) : (
                          <Globe class="h-5 w-5" />
                        )}
                      </div>
                      <div>
                        <div class="flex items-center gap-2">
                          <h2 class="text-xl font-bold">{provider().name}</h2>
                          <Badge variant="outline" class="text-[11px]">
                            {provider().type}
                          </Badge>
                        </div>
                        <p class="text-xs text-muted-foreground mt-0.5">
                          {provider().isLocal
                            ? "本地 API 推理服务，零延迟且数据完全留在本地"
                            : "云端官方 / 兼容协议大模型接口"}
                        </p>
                      </div>
                    </div>

                    <div class="flex items-center gap-2.5">
                      <Show when={isCustom()}>
                        <Button
                          size="icon"
                          variant="ghost"
                          class="text-destructive"
                          onClick={() => {
                            removeProvider(provider().id);
                            setSelectedId("openai");
                            toastStore.info("已删除自定义提供商");
                          }}
                        >
                          <Trash2 class="h-4 w-4" />
                        </Button>
                      </Show>
                      <SeekerSwitch
                        checked={provider().enabled}
                        onCheckedChange={(checked) => {
                          updateProvider(provider().id, { enabled: checked });
                          clearProviderCache(provider().id);
                        }}
                      />
                    </div>
                  </div>

                  {/* 如果是 Ollama，下方直接内嵌完整 Ollama 管理组件 */}
                  <Show
                    when={provider().type !== "ollama"}
                    fallback={<OllamaManager />}
                  >
                    <div class="rounded-2xl border bg-card/85 p-5 space-y-4">
                      <div class="space-y-1.5">
                        <Label class="text-xs text-muted-foreground">API Base URL</Label>
                        <Input
                          class="rounded-xl"
                          value={provider().baseUrl || ""}
                          placeholder="https://api.example.com/v1"
                          onInput={(e) => {
                            updateProvider(provider().id, { baseUrl: e.currentTarget.value });
                            clearProviderCache(provider().id);
                          }}
                        />
                      </div>

                      <div class="space-y-1.5">
                        <Label class="text-xs text-muted-foreground">API Key</Label>
                        <div class="relative flex items-center">
                          <Input
                            type={showKey() ? "text" : "password"}
                            class="rounded-xl pr-10"
                            value={provider().apiKey || ""}
                            placeholder={provider().isLocal ? "本地服务通常无需填写" : "sk-..."}
                            onInput={(e) => {
                              updateProvider(provider().id, { apiKey: e.currentTarget.value });
                              clearProviderCache(provider().id);
                            }}
                          />
                          <button
                            type="button"
                            class="absolute right-3 text-muted-foreground hover:text-foreground"
                            onClick={() => setShowKey(!showKey())}
                          >
                            <Show when={showKey()} fallback={<Eye class="h-4 w-4" />}>
                              <EyeOff class="h-4 w-4" />
                            </Show>
                          </button>
                        </div>
                      </div>

                      <div class="flex flex-wrap items-center gap-2 pt-1">
                        <Button
                          size="sm"
                          variant="outline"
                          class="rounded-xl"
                          disabled={testing()}
                          onClick={() => handleTest(provider())}
                        >
                          <Show when={testing()} fallback={<Plug class="h-3.5 w-3.5 mr-1.5" />}>
                            <Loader2 class="h-3.5 w-3.5 mr-1.5 animate-spin" />
                          </Show>
                          测试连通性
                        </Button>

                        <Show when={provider().type !== "google" && provider().type !== "anthropic"}>
                          <Button
                            size="sm"
                            class="rounded-xl"
                            disabled={syncing()}
                            onClick={() => handleSync(provider())}
                          >
                            <RefreshCw
                              class={`h-3.5 w-3.5 mr-1.5 ${syncing() ? "animate-spin" : ""}`}
                            />
                            同步远程模型列表
                          </Button>
                        </Show>

                        <Show when={st()}>
                          {(s) => (
                            <span
                              class={`inline-flex items-center gap-1.5 text-xs ml-2 ${
                                s().ok
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : "text-destructive"
                              }`}
                            >
                              {s().ok ? (
                                <CheckCircle2 class="h-3.5 w-3.5" />
                              ) : (
                                <AlertCircle class="h-3.5 w-3.5" />
                              )}
                              {s().message}
                            </span>
                          )}
                        </Show>
                      </div>
                    </div>

                    {/* 模型列表管理 */}
                    <div class="rounded-2xl border bg-card/85 p-5 space-y-4">
                      <div class="flex items-center justify-between">
                        <div>
                          <h3 class="text-sm font-semibold">
                            模型列表 ({provider().models.length + (provider().customModels?.length || 0)})
                          </h3>
                          <p class="text-xs text-muted-foreground">
                            点击右侧星标将该模型设为全局默认引擎
                          </p>
                        </div>
                      </div>

                      <div class="divide-y rounded-xl border bg-background/60 max-h-80 overflow-y-auto">
                        <For each={provider().models}>
                          {(m) => {
                            const isDef = () =>
                              modelStore.state.defaultProviderId === provider().id &&
                              modelStore.state.defaultModelId === m.id;
                            return (
                              <div class="flex items-center justify-between px-3.5 py-2.5 text-xs hover:bg-muted/40">
                                <div class="min-w-0">
                                  <div class="font-medium truncate">{m.name}</div>
                                  <div class="text-[11px] font-mono text-muted-foreground truncate">
                                    {m.id}
                                  </div>
                                </div>
                                <Button
                                  size="sm"
                                  variant={isDef() ? "default" : "ghost"}
                                  class="h-7 rounded-lg text-xs gap-1 shrink-0"
                                  onClick={() => {
                                    setDefaultModel(provider().id, m.id);
                                    toastStore.success("已设为全局默认模型", m.name);
                                  }}
                                >
                                  <Star class={`h-3 w-3 ${isDef() ? "fill-current" : ""}`} />
                                  {isDef() ? "默认" : "设为默认"}
                                </Button>
                              </div>
                            );
                          }}
                        </For>

                        <For each={provider().customModels || []}>
                          {(cid) => {
                            const isDef = () =>
                              modelStore.state.defaultProviderId === provider().id &&
                              modelStore.state.defaultModelId === cid;
                            return (
                              <div class="flex items-center justify-between px-3.5 py-2.5 text-xs hover:bg-muted/40">
                                <span class="font-mono">{cid}</span>
                                <div class="flex items-center gap-1">
                                  <Button
                                    size="sm"
                                    variant={isDef() ? "default" : "ghost"}
                                    class="h-7 rounded-lg text-xs gap-1"
                                    onClick={() => setDefaultModel(provider().id, cid)}
                                  >
                                    <Star class={`h-3 w-3 ${isDef() ? "fill-current" : ""}`} />
                                    {isDef() ? "默认" : "设为默认"}
                                  </Button>
                                  <Button
                                    size="icon"
                                    variant="ghost"
                                    class="h-7 w-7 text-destructive"
                                    onClick={() => removeCustomModel(provider().id, cid)}
                                  >
                                    <Trash2 class="h-3.5 w-3.5" />
                                  </Button>
                                </div>
                              </div>
                            );
                          }}
                        </For>
                      </div>

                      <div class="flex gap-2">
                        <Input
                          class="h-9 text-xs rounded-xl"
                          placeholder="手动添加模型 ID（如 gpt-4.1-nano）..."
                          value={customModelInput()}
                          onInput={(e) => setCustomModelInput(e.currentTarget.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && customModelInput().trim()) {
                              addCustomModel(provider().id, customModelInput().trim());
                              setCustomModelInput("");
                            }
                          }}
                        />
                        <Button
                          size="sm"
                          variant="secondary"
                          class="rounded-xl px-4"
                          disabled={!customModelInput().trim()}
                          onClick={() => {
                            addCustomModel(provider().id, customModelInput().trim());
                            setCustomModelInput("");
                          }}
                        >
                          添加模型
                        </Button>
                      </div>
                    </div>
                  </Show>
                </>
              );
            }}
          </Show>

          {/* B. ComfyUI 引擎详情 */}
          <Show when={selectedId() === "__comfyui__"}>
            <div class="flex items-center justify-between pb-4 border-b">
              <div class="flex items-center gap-3">
                <div class="flex h-11 w-11 items-center justify-center rounded-2xl bg-pink-500/12 text-pink-500">
                  <Sparkles class="h-5 w-5" />
                </div>
                <div>
                  <h2 class="text-xl font-bold">ComfyUI 图像引擎</h2>
                  <p class="text-xs text-muted-foreground mt-0.5">
                    原生支持 Anima 2.9B、Z-Image Turbo 分体式 UNET 与标准 Checkpoint 工作流
                  </p>
                </div>
              </div>
              <SeekerSwitch
                checked={toolStore.state.comfyui.enabled}
                onCheckedChange={(checked) => updateComfyUIConfig({ enabled: checked })}
              />
            </div>

            <div class="rounded-2xl border bg-card/85 p-5 space-y-4">
              <div class="space-y-1.5">
                <Label class="text-xs text-muted-foreground">服务地址</Label>
                <div class="flex gap-2">
                  <Input
                    class="rounded-xl"
                    value={toolStore.state.comfyui.baseUrl}
                    placeholder="http://127.0.0.1:8188"
                    onInput={(e) => updateComfyUIConfig({ baseUrl: e.currentTarget.value })}
                  />
                  <Button class="rounded-xl shrink-0" disabled={syncing()} onClick={handleCheckComfyUI}>
                    <Show when={syncing()} fallback={<RefreshCw class="h-4 w-4 mr-1.5" />}>
                      <Loader2 class="h-4 w-4 mr-1.5 animate-spin" />
                    </Show>
                    检测并同步
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    class="rounded-xl shrink-0"
                    title="中断当前队列"
                    onClick={() => interruptComfyUI(toolStore.state.comfyui.baseUrl).catch(() => {})}
                  >
                    <Square class="h-4 w-4" />
                  </Button>
                </div>
              </div>

              <Show when={statusMap().__comfyui__}>
                {(s) => (
                  <div
                    class={`flex items-center gap-1.5 text-xs ${
                      s().ok ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"
                    }`}
                  >
                    {s().ok ? <CheckCircle2 class="h-3.5 w-3.5" /> : <AlertCircle class="h-3.5 w-3.5" />}
                    {s().message}
                  </div>
                )}
              </Show>

              <Show when={comfyStats()?.devices && comfyStats()!.devices!.length > 0}>
                <div class="space-y-2 pt-2 border-t">
                  <For each={comfyStats()!.devices}>
                    {(dev) => {
                      const pct = () =>
                        dev.vram_total > 0
                          ? Math.round(((dev.vram_total - dev.vram_free) / dev.vram_total) * 100)
                          : 0;
                      return (
                        <div class="rounded-xl border bg-muted/30 p-3 space-y-1.5">
                          <div class="flex justify-between text-xs">
                            <span class="font-medium">{dev.name}</span>
                            <span class="text-muted-foreground">
                              空闲 {(dev.vram_free / 1024 ** 3).toFixed(1)} /{" "}
                              {(dev.vram_total / 1024 ** 3).toFixed(1)} GB
                            </span>
                          </div>
                          <div class="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                            <div
                              class="h-full bg-gradient-to-r from-primary to-pink-500 rounded-full"
                              style={{ width: `${pct()}%` }}
                            />
                          </div>
                        </div>
                      );
                    }}
                  </For>
                </div>
              </Show>

              <Show when={comfyCheckpoints().length > 0}>
                <div class="space-y-1.5 pt-2 border-t">
                  <Label class="text-xs text-muted-foreground">
                    默认绘图模型 ({comfyCheckpoints().length})
                  </Label>
                  <select
                    class="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
                    value={toolStore.state.comfyui.defaultCheckpoint}
                    onChange={(e) =>
                      updateComfyUIConfig({ defaultCheckpoint: e.currentTarget.value })
                    }
                  >
                    <For each={comfyCheckpoints()}>
                      {(c) => <option value={c}>{c}</option>}
                    </For>
                  </select>
                </div>
              </Show>

              <Show when={comfyLoras().length > 0}>
                <div class="space-y-1.5">
                  <Label class="text-xs text-muted-foreground">已检测 LoRA ({comfyLoras().length})</Label>
                  <div class="flex flex-wrap gap-1.5">
                    <For each={comfyLoras()}>
                      {(l) => (
                        <Badge variant="outline" class="text-xs rounded-lg">
                          {l}
                        </Badge>
                      )}
                    </For>
                  </div>
                </div>
              </Show>

              <div class="pt-3 border-t flex justify-end">
                <Button
                  class="rounded-xl gap-1.5 bg-gradient-to-r from-primary to-violet-600 text-primary-foreground"
                  onClick={() => navigate("/studio")}
                >
                  前往 AI 绘图工坊创作
                  <ArrowUpRight class="h-4 w-4" />
                </Button>
              </div>
            </div>
          </Show>

          {/* C. SD WebUI 引擎详情 */}
          <Show when={selectedId() === "__sdwebui__"}>
            <div class="flex items-center justify-between pb-4 border-b">
              <div class="flex items-center gap-3">
                <div class="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-500/12 text-amber-500">
                  <ImageIcon class="h-5 w-5" />
                </div>
                <div>
                  <h2 class="text-xl font-bold">Stable Diffusion WebUI / Forge</h2>
                  <p class="text-xs text-muted-foreground mt-0.5">
                    启动时需附带 <code class="text-xs">--api</code> 参数以开启 REST 绘图接口
                  </p>
                </div>
              </div>
              <SeekerSwitch
                checked={toolStore.state.sdWebui.enabled}
                onCheckedChange={(checked) => updateSDWebUIConfig({ enabled: checked })}
              />
            </div>

            <div class="rounded-2xl border bg-card/85 p-5 space-y-4">
              <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div class="space-y-1.5">
                  <Label class="text-xs text-muted-foreground">服务地址</Label>
                  <Input
                    class="rounded-xl"
                    value={toolStore.state.sdWebui.baseUrl}
                    onInput={(e) => updateSDWebUIConfig({ baseUrl: e.currentTarget.value })}
                  />
                </div>
                <div class="space-y-1.5">
                  <Label class="text-xs text-muted-foreground">API Key (可选)</Label>
                  <Input
                    type="password"
                    class="rounded-xl"
                    value={toolStore.state.sdWebui.apiKey || ""}
                    onInput={(e) => updateSDWebUIConfig({ apiKey: e.currentTarget.value })}
                  />
                </div>
              </div>

              <div class="flex items-center gap-3">
                <Button class="rounded-xl" disabled={syncing()} onClick={handleCheckSDWebUI}>
                  <RefreshCw class={`h-4 w-4 mr-1.5 ${syncing() ? "animate-spin" : ""}`} />
                  检测并获取模型
                </Button>
                <Show when={statusMap().__sdwebui__}>
                  {(s) => (
                    <span
                      class={`text-xs ${
                        s().ok ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"
                      }`}
                    >
                      {s().message}
                    </span>
                  )}
                </Show>
              </div>

              <Show when={sdModels().length > 0}>
                <div class="flex flex-wrap gap-1.5 pt-2 border-t">
                  <For each={sdModels()}>
                    {(m) => (
                      <Badge
                        variant={toolStore.state.sdWebui.defaultModel === m.title ? "default" : "secondary"}
                        class="cursor-pointer rounded-lg text-xs"
                        onClick={() => updateSDWebUIConfig({ defaultModel: m.title })}
                      >
                        {m.model_name || m.title}
                      </Badge>
                    )}
                  </For>
                </div>
              </Show>
            </div>
          </Show>

          {/* D. 添加自定义 OpenAI 兼容网关 */}
          <Show when={selectedId() === "__add_custom__"}>
            <div class="pb-4 border-b">
              <h2 class="text-xl font-bold">添加自定义 API 网关</h2>
              <p class="text-xs text-muted-foreground mt-1">
                支持 One-API、New-API、vLLM、SGLang、Groq、Together、火山引擎等任意兼容协议。
              </p>
            </div>

            <div class="rounded-2xl border bg-card/85 p-5 space-y-4">
              <div class="space-y-1.5">
                <Label class="text-xs text-muted-foreground">服务名称</Label>
                <Input
                  class="rounded-xl"
                  placeholder="如：本地 vLLM / 公司 One-API"
                  value={newName()}
                  onInput={(e) => setNewName(e.currentTarget.value)}
                />
              </div>
              <div class="space-y-1.5">
                <Label class="text-xs text-muted-foreground">接口协议类型</Label>
                <select
                  class="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
                  value={newType()}
                  onChange={(e) => setNewType(e.currentTarget.value as ProviderType)}
                >
                  <option value="openai-compatible">OpenAI 兼容协议</option>
                  <option value="openai">OpenAI 原生</option>
                  <option value="anthropic">Anthropic</option>
                  <option value="google">Google Gemini</option>
                  <option value="deepseek">DeepSeek</option>
                </select>
              </div>
              <div class="space-y-1.5">
                <Label class="text-xs text-muted-foreground">Base URL</Label>
                <Input
                  class="rounded-xl"
                  placeholder="https://api.example.com/v1"
                  value={newBaseUrl()}
                  onInput={(e) => setNewBaseUrl(e.currentTarget.value)}
                />
              </div>
              <div class="space-y-1.5">
                <Label class="text-xs text-muted-foreground">API Key</Label>
                <Input
                  type="password"
                  class="rounded-xl"
                  placeholder="sk-...（本地服务可留空）"
                  value={newApiKey()}
                  onInput={(e) => setNewApiKey(e.currentTarget.value)}
                />
              </div>
              <Button
                class="rounded-xl"
                disabled={!newName().trim() || !newBaseUrl().trim()}
                onClick={handleCreateCustomProvider}
              >
                <Plus class="h-4 w-4 mr-1.5" />
                保存并配置
              </Button>
            </div>
          </Show>
        </div>
      </section>
    </div>
  );
}
