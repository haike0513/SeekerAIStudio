/**
 * 对话历史中心页面 (/history)
 * 支持全文检索、一键续聊、导出 Markdown、单条删除与批量清空
 */
import { createSignal, createMemo, For, Show } from "solid-js";
import { useNavigate } from "@solidjs/router";
import { useSessions } from "@/lib/solidjs/use-sessions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toastStore } from "@/lib/toast";
import {
  Search,
  MessageSquare,
  Trash2,
  Download,
  Plus,
  Clock,
  ArrowUpRight,
  Sparkles,
} from "lucide-solid";

export default function HistoryPage() {
  const navigate = useNavigate();
  const { sessions, createSession, deleteSession, clearAllSessions } = useSessions();
  const [query, setQuery] = createSignal("");

  const filtered = createMemo(() => {
    const q = query().trim().toLowerCase();
    const sorted = [...sessions()].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    if (!q) return sorted;
    return sorted.filter((s) => {
      if ((s.title || "").toLowerCase().includes(q)) return true;
      return (s.messages || []).some((m: any) => {
        const text =
          typeof m.content === "string"
            ? m.content
            : Array.isArray(m.parts)
            ? m.parts.map((p: any) => p.text || "").join(" ")
            : "";
        return text.toLowerCase().includes(q);
      });
    });
  });

  const formatTime = (ts?: number) => {
    if (!ts) return "刚刚";
    return new Date(ts).toLocaleString("zh-CN", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const getPreviewText = (session: any): string => {
    const msgs = session.messages || [];
    if (msgs.length === 0) return "暂无消息内容";
    const last = msgs[msgs.length - 1];
    if (typeof last.content === "string" && last.content) return last.content;
    if (Array.isArray(last.parts)) {
      const txt = last.parts
        .filter((p: any) => p.type === "text")
        .map((p: any) => p.text)
        .join("");
      if (txt) return txt;
    }
    return "包含多模态消息";
  };

  const handleExportMarkdown = (session: any) => {
    const lines = [`# ${session.title || "未命名对话"}`, ""];
    for (const m of session.messages || []) {
      const role = m.role === "user" ? "用户" : "AI 助手";
      const content =
        typeof m.content === "string"
          ? m.content
          : Array.isArray(m.parts)
          ? m.parts.map((p: any) => p.text || "").join("")
          : "";
      lines.push(`## ${role}`, "", content, "");
    }
    const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(session.title || "chat").replace(/[\\/:*?"<>|]/g, "_")}.md`;
    a.click();
    URL.revokeObjectURL(url);
    toastStore.success("已导出 Markdown 文件");
  };

  return (
    <div class="space-y-6 pb-8 studio-page-enter">
      <div class="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 class="text-2xl font-bold tracking-tight sm:text-3xl">对话历史中心</h1>
          <p class="text-sm text-muted-foreground mt-1">
            共保存 {sessions().length} 条会话，支持全文关键词检索与一键导出 Markdown。
          </p>
        </div>
        <div class="flex items-center gap-2">
          <Show when={sessions().length > 0}>
            <Button
              variant="outline"
              size="sm"
              class="rounded-xl text-destructive hover:text-destructive"
              onClick={() => {
                clearAllSessions();
                toastStore.info("已清空全部历史会话");
              }}
            >
              <Trash2 class="h-4 w-4 mr-1.5" />
              清空全部
            </Button>
          </Show>
          <Button
            size="sm"
            class="rounded-xl bg-gradient-to-r from-primary to-violet-600 text-primary-foreground shadow-sm shadow-primary/25"
            onClick={() => {
              const sid = createSession("openai:gpt-4.1");
              navigate(`/chat/${sid}`);
            }}
          >
            <Plus class="h-4 w-4 mr-1.5" />
            新建对话
          </Button>
        </div>
      </div>

      {/* 搜索条 */}
      <div class="relative max-w-md">
        <Search class="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          class="pl-10 rounded-xl bg-card/85"
          placeholder="搜索会话标题或聊天正文..."
          value={query()}
          onInput={(e) => setQuery(e.currentTarget.value)}
        />
      </div>

      {/* 会话网格 */}
      <Show
        when={filtered().length > 0}
        fallback={
          <div class="rounded-3xl border border-dashed bg-card/60 py-16 text-center space-y-3">
            <div class="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <Sparkles class="h-6 w-6" />
            </div>
            <div class="font-medium">还没有匹配的对话记录</div>
            <p class="text-xs text-muted-foreground">点击右上角「新建对话」开始一次全新的 AI 创作</p>
          </div>
        }
      >
        <div class="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          <For each={filtered()}>
            {(session) => (
              <div class="group rounded-2xl border bg-card/90 p-5 studio-card-hover studio-shine flex flex-col justify-between gap-4">
                <div class="space-y-2.5">
                  <div class="flex items-start justify-between gap-2">
                    <div class="flex items-center gap-2 min-w-0">
                      <div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                        <MessageSquare class="h-4 w-4" />
                      </div>
                      <h3 class="font-semibold text-sm truncate group-hover:text-primary transition-colors">
                        {session.title || "未命名对话"}
                      </h3>
                    </div>
                    <Badge variant="secondary" class="text-[10px] shrink-0">
                      {session.messages?.length || 0} 条
                    </Badge>
                  </div>

                  <p class="text-xs text-muted-foreground line-clamp-3 leading-relaxed">
                    {getPreviewText(session)}
                  </p>
                </div>

                <div class="flex items-center justify-between border-t pt-3 text-xs text-muted-foreground">
                  <span class="inline-flex items-center gap-1">
                    <Clock class="h-3 w-3" />
                    {formatTime(session.updatedAt)}
                  </span>

                  <div class="flex items-center gap-1">
                    <Button
                      size="icon"
                      variant="ghost"
                      class="h-7 w-7 rounded-lg"
                      title="导出 Markdown"
                      onClick={() => handleExportMarkdown(session)}
                    >
                      <Download class="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      class="h-7 w-7 rounded-lg text-destructive hover:text-destructive"
                      title="删除会话"
                      onClick={() => {
                        deleteSession(session.id);
                        toastStore.info("已删除会话");
                      }}
                    >
                      <Trash2 class="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      class="h-7 rounded-lg px-2.5 text-xs gap-1"
                      onClick={() => navigate(`/chat/${session.id}`)}
                    >
                      继续
                      <ArrowUpRight class="h-3 w-3" />
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </For>
        </div>
      </Show>
    </div>
  );
}
