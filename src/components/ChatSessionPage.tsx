/**
 * 旗舰级 AI 对话工作台 (/chat/:sessionId)
 * 对标 Cherry Studio / Claude Desktop：多模型实时切换、角色预设、高级推理参数、
 * 可搜索会话历史侧栏、流式打字光标、一键复制/重生成/导出 Markdown
 */

import { createSignal, createMemo, For, Show, createTrackedEffect } from "solid-js";
import { useParams, useNavigate, useSearchParams } from "@solidjs/router";
import { streamText } from "ai";
import { useSessions } from "@/lib/solidjs/use-sessions";
import { modelStore, setDefaultModel } from "@/lib/store";
import { getLanguageModel, AI_ROLES, getRoleById, getDefaultRole } from "@/lib/ai";
import { Markdown } from "@/components/Markdown";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toastStore } from "@/lib/toast";
import {
  Send,
  Square,
  Plus,
  Search,
  Trash2,
  Copy,
  Check,
  RotateCcw,
  Download,
  SlidersHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
  Bot,
  User,
  ArrowDown,
  MessageSquare,
  Cpu,
  AlertCircle,
} from "lucide-solid";

interface LocalChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  model?: string;
  createdAt: number;
  durationMs?: number;
  error?: string;
}

export default function ChatSessionPage() {
  const params = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { sessions, createSession, deleteSession, updateSession } = useSessions();
  const getSession = (sid: string) => sessions().find((s) => s.id === sid);
  const updateSessionTitle = (sid: string, title: string) => updateSession(sid, { title });
  const updateSessionMessages = (sid: string, msgs: any[]) =>
    updateSession(sid, { messages: msgs, updatedAt: Date.now() });

  const [showHistory, setShowHistory] = createSignal(true);
  const [historySearch, setHistorySearch] = createSignal("");
  const [showParams, setShowParams] = createSignal(false);

  const [selectedModel, setSelectedModel] = createSignal(modelStore.getDefaultFullModelId());
  const [selectedRoleId, setSelectedRoleId] = createSignal(
    (searchParams.role as string) || getDefaultRole().id
  );
  const [customSystemPrompt, setCustomSystemPrompt] = createSignal("");
  const [temperature, setTemperature] = createSignal(0.7);
  const [maxTokens, setMaxTokens] = createSignal(4096);

  const [messages, setMessages] = createSignal<LocalChatMessage[]>([]);
  const [input, setInput] = createSignal("");
  const [isStreaming, setIsStreaming] = createSignal(false);
  const [copiedId, setCopiedId] = createSignal<string | null>(null);
  const [showScrollBottom, setShowScrollBottom] = createSignal(false);

  let abortController: AbortController | null = null;
  let scrollContainerRef: HTMLDivElement | undefined;
  let consumedInitialMsg = false;

  const availableModels = createMemo(() => modelStore.getAllAvailableModels());
  const currentSession = createMemo(() => (params.sessionId ? getSession(params.sessionId) : undefined));

  const filteredSessions = createMemo(() => {
    const q = historySearch().trim().toLowerCase();
    const list = [...sessions()].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    if (!q) return list;
    return list.filter((s) => (s.title || "").toLowerCase().includes(q));
  });

  const activeSystemPrompt = createMemo(() => {
    if (customSystemPrompt().trim()) return customSystemPrompt().trim();
    return getRoleById(selectedRoleId())?.systemPrompt || getDefaultRole().systemPrompt;
  });

  const scrollToBottom = (smooth = true) => {
    if (!scrollContainerRef) return;
    scrollContainerRef.scrollTo({
      top: scrollContainerRef.scrollHeight,
      behavior: smooth ? "smooth" : "auto",
    });
  };

  // 加载当前会话消息
  createTrackedEffect(() => {
    const sid = params.sessionId;
    if (!sid) return;
    const session = getSession(sid);
    if (!session) {
      setMessages([]);
      return;
    }
    const loaded: LocalChatMessage[] = (session.messages || []).map((m: any, i: number) => ({
      id: m.id || `msg-${i}`,
      role: m.role === "user" ? "user" : "assistant",
      content:
        typeof m.content === "string"
          ? m.content
          : Array.isArray(m.parts)
          ? m.parts
              .filter((p: any) => p.type === "text")
              .map((p: any) => p.text)
              .join("")
          : "",
      model: m.model,
      createdAt: m.createdAt || Date.now(),
      durationMs: m.durationMs,
    }));
    setMessages(loaded);
    queueMicrotask(() => scrollToBottom(false));
  });

  // 处理来自首页的 initialMessage
  createTrackedEffect(() => {
    const initial = searchParams.initialMessage;
    const sid = params.sessionId;
    if (initial && typeof initial === "string" && sid && !consumedInitialMsg) {
      consumedInitialMsg = true;
      setSearchParams({ initialMessage: undefined }, { replace: true });
      queueMicrotask(() => sendPrompt(initial));
    }
  });

  const persistMessages = (sid: string, list: LocalChatMessage[]) => {
    const uiMsgs = list.map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      parts: [{ type: "text", text: m.content }],
      model: m.model,
      createdAt: m.createdAt,
      durationMs: m.durationMs,
    }));
    updateSessionMessages(sid, uiMsgs as any);
  };

  const stopGeneration = () => {
    if (abortController) {
      abortController.abort();
      abortController = null;
    }
    setIsStreaming(false);
    toastStore.info("已停止生成");
  };

  const sendPrompt = async (overrideText?: string, baseHistory?: LocalChatMessage[]) => {
    const text = (overrideText ?? input()).trim();
    if (!text || isStreaming()) return;

    let sid = params.sessionId;
    if (!sid) {
      sid = createSession(selectedModel(), selectedRoleId());
      updateSessionTitle(sid, text.slice(0, 24));
      navigate(`/chat/${sid}`, { replace: true });
    }

    const userMsg: LocalChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: text,
      createdAt: Date.now(),
    };

    const history = baseHistory ?? messages();
    const withUser = [...history, userMsg];

    // 首条消息自动更新标题
    if (history.length === 0) {
      updateSessionTitle(sid, text.slice(0, 26) + (text.length > 26 ? "..." : ""));
    }

    const assistantId = `a-${Date.now() + 1}`;
    const assistantMsg: LocalChatMessage = {
      id: assistantId,
      role: "assistant",
      content: "",
      model: selectedModel(),
      createdAt: Date.now(),
    };

    setInput("");
    setMessages([...withUser, assistantMsg]);
    persistMessages(sid, [...withUser, assistantMsg]);
    queueMicrotask(() => scrollToBottom());

    const model = getLanguageModel(selectedModel());
    if (!model) {
      const errText = `模型 "${selectedModel()}" 尚未启用或未配置 API Key，请先前往「模型与工具 API」页面完成配置。`;
      const failed = [...withUser, { ...assistantMsg, content: errText, error: errText }];
      setMessages(failed);
      persistMessages(sid, failed);
      toastStore.error("模型不可用", "请先在模型管理页启用对应提供商并填写 API Key");
      return;
    }

    setIsStreaming(true);
    abortController = new AbortController();
    const started = performance.now();

    try {
      const result = streamText({
        model,
        instructions: activeSystemPrompt(),
        messages: withUser.map((m) => ({ role: m.role, content: m.content })),
        temperature: temperature(),
        maxOutputTokens: maxTokens(),
        abortSignal: abortController.signal,
      });

      let fullText = "";
      for await (const delta of result.textStream) {
        fullText += delta;
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, content: fullText } : m))
        );
        scrollToBottom(false);
      }

      const elapsed = Math.round(performance.now() - started);
      const finalList = messages().map((m) =>
        m.id === assistantId ? { ...m, content: fullText || "(空响应)", durationMs: elapsed } : m
      );
      setMessages(finalList);
      persistMessages(sid, finalList);
    } catch (error: any) {
      if (error?.name === "AbortError") {
        persistMessages(sid, messages());
      } else {
        const msg = error instanceof Error ? error.message : String(error);
        const finalList = messages().map((m) =>
          m.id === assistantId
            ? {
                ...m,
                content: m.content || `请求失败：${msg}`,
                error: msg,
              }
            : m
        );
        setMessages(finalList);
        persistMessages(sid, finalList);
        toastStore.error("生成失败", msg);
      }
    } finally {
      setIsStreaming(false);
      abortController = null;
    }
  };

  const handleRegenerate = (assistantIdx: number) => {
    if (isStreaming()) return;
    const list = messages();
    let lastUserIdx = assistantIdx - 1;
    while (lastUserIdx >= 0 && list[lastUserIdx].role !== "user") {
      lastUserIdx--;
    }
    if (lastUserIdx < 0) return;
    const prompt = list[lastUserIdx].content;
    const base = list.slice(0, lastUserIdx);
    sendPrompt(prompt, base);
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      toastStore.success("已复制到剪贴板");
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      toastStore.error("复制失败");
    }
  };

  const handleExport = () => {
    const title = currentSession()?.title || "AI对话记录";
    const md = [
      `# ${title}`,
      "",
      ...messages().flatMap((m) => [
        `## ${m.role === "user" ? "用户" : `AI (${m.model || selectedModel()})`}`,
        "",
        m.content,
        "",
      ]),
    ].join("\n");
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${title.replace(/[\\/:*?"<>|]/g, "_")}.md`;
    a.click();
    URL.revokeObjectURL(url);
    toastStore.success("已导出为 Markdown");
  };

  return (
    <div class="flex h-[calc(100vh-3.25rem)] w-full overflow-hidden">
      {/* 左侧可折叠会话列表 */}
      <Show when={showHistory()}>
        <aside class="hidden md:flex w-64 shrink-0 flex-col border-r bg-card/75 backdrop-blur-md">
          <div class="p-3 space-y-2.5 border-b">
            <div class="flex items-center justify-between">
              <span class="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                会话列表 ({sessions().length})
              </span>
              <Button
                size="icon"
                variant="ghost"
                class="h-7 w-7 rounded-lg"
                title="新建会话"
                onClick={() => {
                  const sid = createSession(selectedModel(), selectedRoleId());
                  navigate(`/chat/${sid}`);
                }}
              >
                <Plus class="h-4 w-4" />
              </Button>
            </div>
            <div class="relative">
              <Search class="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                class="h-8 pl-8 text-xs rounded-lg bg-background/70"
                placeholder="搜索会话..."
                value={historySearch()}
                onInput={(e) => setHistorySearch(e.currentTarget.value)}
              />
            </div>
          </div>

          <div class="flex-1 overflow-y-auto p-2 space-y-1">
            <For each={filteredSessions()}>
              {(s) => {
                const active = () => s.id === params.sessionId;
                return (
                  <div
                    class={`group flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs cursor-pointer transition-all ${
                      active()
                        ? "bg-accent text-accent-foreground font-medium shadow-2xs"
                        : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                    }`}
                    onClick={() => navigate(`/chat/${s.id}`)}
                  >
                    <div class="flex items-center gap-2 min-w-0">
                      <MessageSquare class="h-3.5 w-3.5 shrink-0 text-primary/80" />
                      <span class="truncate">{s.title || "未命名对话"}</span>
                    </div>
                    <button
                      type="button"
                      class="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive transition-opacity"
                      title="删除会话"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteSession(s.id);
                        toastStore.info("已删除会话");
                        if (active()) navigate("/chat");
                      }}
                    >
                      <Trash2 class="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              }}
            </For>
          </div>
        </aside>
      </Show>

      {/* 右侧主对话区 */}
      <div class="flex flex-1 flex-col min-w-0 h-full relative">
        {/* 顶部工具栏 */}
        <header class="flex flex-wrap items-center justify-between gap-2 border-b bg-card/75 px-4 py-2.5 backdrop-blur-md z-20">
          <div class="flex items-center gap-2 min-w-0">
            <Button
              size="icon"
              variant="ghost"
              class="hidden md:inline-flex h-8 w-8 rounded-lg"
              onClick={() => setShowHistory(!showHistory())}
              title={showHistory() ? "收起会话栏" : "展开会话栏"}
            >
              <Show when={showHistory()} fallback={<PanelLeftOpen class="h-4 w-4" />}>
                <PanelLeftClose class="h-4 w-4" />
              </Show>
            </Button>

            {/* 模型切换 */}
            <div class="flex items-center gap-1.5 rounded-xl border bg-background/85 px-2.5 py-1">
              <Cpu class="h-3.5 w-3.5 text-primary shrink-0" />
              <select
                class="bg-transparent text-xs font-medium outline-none max-w-[180px]"
                value={selectedModel()}
                onChange={(e) => {
                  const val = e.currentTarget.value;
                  setSelectedModel(val);
                  const parsed = modelStore.parseFullModelId(val);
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

            {/* 角色预设切换 */}
            <select
              class="h-8 rounded-xl border bg-background/85 px-2.5 text-xs outline-none hidden sm:block"
              value={selectedRoleId()}
              onChange={(e) => setSelectedRoleId(e.currentTarget.value)}
            >
              <For each={AI_ROLES}>
                {(role) => <option value={role.id}>{role.name}</option>}
              </For>
            </select>
          </div>

          <div class="flex items-center gap-1.5">
            <Button
              size="sm"
              variant={showParams() ? "secondary" : "ghost"}
              class="h-8 rounded-lg text-xs gap-1.5"
              onClick={() => setShowParams(!showParams())}
            >
              <SlidersHorizontal class="h-3.5 w-3.5" />
              <span class="hidden sm:inline">参数</span>
            </Button>
            <Button
              size="icon"
              variant="ghost"
              class="h-8 w-8 rounded-lg"
              title="导出 Markdown"
              disabled={messages().length === 0}
              onClick={handleExport}
            >
              <Download class="h-4 w-4" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              class="h-8 w-8 rounded-lg text-muted-foreground hover:text-destructive"
              title="清空当前对话"
              disabled={messages().length === 0 || isStreaming()}
              onClick={() => {
                setMessages([]);
                if (params.sessionId) persistMessages(params.sessionId, []);
                toastStore.info("已清空对话内容");
              }}
            >
              <Trash2 class="h-4 w-4" />
            </Button>
          </div>
        </header>

        {/* 可折叠推理参数面板 */}
        <Show when={showParams()}>
          <div class="border-b bg-card/90 px-4 py-3 backdrop-blur-md studio-fade-up">
            <div class="mx-auto max-w-3xl grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div class="space-y-1.5">
                <div class="flex justify-between">
                  <span class="text-muted-foreground">Temperature</span>
                  <span class="font-mono font-medium">{temperature().toFixed(1)}</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="2"
                  step="0.1"
                  class="w-full accent-primary"
                  value={temperature()}
                  onInput={(e) => setTemperature(parseFloat(e.currentTarget.value))}
                />
              </div>

              <div class="space-y-1.5">
                <div class="flex justify-between">
                  <span class="text-muted-foreground">Max Output Tokens</span>
                  <span class="font-mono font-medium">{maxTokens()}</span>
                </div>
                <input
                  type="range"
                  min="512"
                  max="16384"
                  step="512"
                  class="w-full accent-primary"
                  value={maxTokens()}
                  onInput={(e) => setMaxTokens(parseInt(e.currentTarget.value, 10))}
                />
              </div>

              <div class="space-y-1.5">
                <span class="text-muted-foreground">自定义 System Prompt（覆盖角色）</span>
                <Input
                  class="h-8 text-xs rounded-lg"
                  placeholder="留空则使用当前角色预设..."
                  value={customSystemPrompt()}
                  onInput={(e) => setCustomSystemPrompt(e.currentTarget.value)}
                />
              </div>
            </div>
          </div>
        </Show>

        {/* 对话消息流 */}
        <div
          ref={scrollContainerRef}
          class="flex-1 overflow-y-auto px-4 py-6"
          onScroll={(e) => {
            const el = e.currentTarget;
            const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
            setShowScrollBottom(!nearBottom);
          }}
        >
          <div class="mx-auto max-w-3xl space-y-6">
            <Show
              when={messages().length > 0}
              fallback={
                <div class="py-20 text-center space-y-4 studio-fade-up">
                  <div class="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-primary/20 to-violet-500/20 text-primary shadow-sm">
                    <Sparkles class="h-7 w-7" />
                  </div>
                  <div class="space-y-1">
                    <h2 class="text-lg font-semibold">开始一段新对话</h2>
                    <p class="text-xs text-muted-foreground">
                      当前角色：{getRoleById(selectedRoleId())?.name} · 随时可在顶部切换模型或调节参数
                    </p>
                  </div>
                </div>
              }
            >
              <For each={messages()}>
                {(msg, idx) => {
                  const isUser = msg.role === "user";
                  const isLastStreaming = () =>
                    isStreaming() && idx() === messages().length - 1 && !isUser;

                  return (
                    <div
                      class={`group flex gap-3.5 studio-fade-up ${
                        isUser ? "flex-row-reverse" : "flex-row"
                      }`}
                    >
                      <div
                        class={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl shadow-2xs ${
                          isUser
                            ? "bg-gradient-to-br from-primary to-violet-600 text-primary-foreground"
                            : "border bg-card text-primary"
                        }`}
                      >
                        <Show when={isUser} fallback={<Bot class="h-4 w-4" />}>
                          <User class="h-4 w-4" />
                        </Show>
                      </div>

                      <div
                        class={`min-w-0 max-w-[84%] space-y-1.5 ${
                          isUser ? "items-end text-right" : "items-start text-left"
                        }`}
                      >
                        <div class="flex items-center gap-2 text-[11px] text-muted-foreground px-1">
                          <Show when={!isUser}>
                            <span class="font-medium text-foreground/80">
                              {msg.model || selectedModel()}
                            </span>
                            <Show when={msg.durationMs}>
                              <span>· {(msg.durationMs! / 1000).toFixed(1)}s</span>
                            </Show>
                          </Show>
                        </div>

                        <div
                          class={`rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-2xs ${
                            isUser
                              ? "bg-gradient-to-br from-primary to-violet-600 text-primary-foreground text-left"
                              : msg.error
                              ? "border border-destructive/40 bg-destructive/5 text-foreground"
                              : "border bg-card/90 backdrop-blur-xs text-foreground"
                          }`}
                        >
                          <Show when={msg.error}>
                            <div class="flex items-center gap-1.5 text-xs font-medium text-destructive mb-1.5">
                              <AlertCircle class="h-3.5 w-3.5" />
                              请求异常
                            </div>
                          </Show>
                          <Show
                            when={!isUser}
                            fallback={<div class="whitespace-pre-wrap">{msg.content}</div>}
                          >
                            <div class="prose prose-sm dark:prose-invert max-w-none">
                              <Markdown content={msg.content || (isLastStreaming() ? "正在思考..." : "")} />
                              <Show when={isLastStreaming()}>
                                <span class="studio-cursor" />
                              </Show>
                            </div>
                          </Show>
                        </div>

                        {/* 消息悬浮操作条 */}
                        <div
                          class={`flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity px-1 ${
                            isUser ? "justify-end" : "justify-start"
                          }`}
                        >
                          <button
                            type="button"
                            class="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground"
                            onClick={() => handleCopy(msg.id, msg.content)}
                          >
                            <Show when={copiedId() === msg.id} fallback={<Copy class="h-3 w-3" />}>
                              <Check class="h-3 w-3 text-emerald-500" />
                            </Show>
                            复制
                          </button>

                          <Show when={!isUser && !isStreaming()}>
                            <button
                              type="button"
                              class="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground"
                              onClick={() => handleRegenerate(idx())}
                            >
                              <RotateCcw class="h-3 w-3" />
                              重生成
                            </button>
                          </Show>
                        </div>
                      </div>
                    </div>
                  );
                }}
              </For>
            </Show>
          </div>
        </div>

        {/* 回到底部悬浮按钮 */}
        <Show when={showScrollBottom()}>
          <Button
            size="icon"
            variant="secondary"
            class="absolute bottom-28 right-6 z-20 h-9 w-9 rounded-full shadow-lg border studio-glass"
            onClick={() => scrollToBottom()}
          >
            <ArrowDown class="h-4 w-4" />
          </Button>
        </Show>

        {/* 底部流光输入区 */}
        <div class="border-t bg-background/80 px-4 py-3 backdrop-blur-md">
          <div class="mx-auto max-w-3xl">
            <div
              class="studio-glow-border rounded-2xl border bg-card/95 p-2.5 shadow-lg"
              data-active={isStreaming() ? "true" : "false"}
            >
              <textarea
                rows={2}
                class="w-full resize-none bg-transparent px-2 py-1 text-sm outline-none placeholder:text-muted-foreground"
                placeholder="输入消息... (Enter 发送，Shift+Enter 换行)"
                value={input()}
                onInput={(e) => setInput(e.currentTarget.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    sendPrompt();
                  }
                }}
              />
              <div class="flex items-center justify-between pt-2 border-t border-border/50 px-1">
                <div class="flex items-center gap-2 text-[11px] text-muted-foreground">
                  <Badge variant="outline" class="text-[10px] font-normal">
                    {getRoleById(selectedRoleId())?.name}
                  </Badge>
                  <Show when={isStreaming()}>
                    <span class="text-primary animate-pulse font-medium">正在流式输出...</span>
                  </Show>
                </div>

                <Show
                  when={!isStreaming()}
                  fallback={
                    <Button
                      size="sm"
                      variant="destructive"
                      class="rounded-xl gap-1.5"
                      onClick={stopGeneration}
                    >
                      <Square class="h-3.5 w-3.5" />
                      停止生成
                    </Button>
                  }
                >
                  <Button
                    size="sm"
                    class="rounded-xl gap-1.5 bg-gradient-to-r from-primary to-violet-600 text-primary-foreground shadow-sm shadow-primary/25 hover:opacity-95"
                    disabled={!input().trim()}
                    onClick={() => sendPrompt()}
                  >
                    <span>发送</span>
                    <Send class="h-3.5 w-3.5" />
                  </Button>
                </Show>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
