/**
 * 旗舰级 Markdown 渲染组件
 * 支持带语言标签与一键复制按钮的代码块、精致表格、引用与行内代码样式
 */

import { type Component, createMemo } from "solid-js";
import { marked, Renderer } from "marked";
import { cn } from "@/lib/utils";
import { toastStore } from "@/lib/toast";

export interface MarkdownProps {
  content: string;
  class?: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const renderer = new Renderer();
renderer.code = ({ text, lang }) => {
  const language = (lang || "text").trim();
  const escaped = escapeHtml(text);
  const encoded = encodeURIComponent(text);
  return `
    <div class="my-3 overflow-hidden rounded-xl border border-border/80 bg-zinc-950 text-zinc-100 shadow-xs">
      <div class="flex items-center justify-between border-b border-zinc-800 bg-zinc-900/90 px-3.5 py-1.5 text-[11px] text-zinc-400">
        <span class="font-mono uppercase tracking-wider">${escapeHtml(language)}</span>
        <button
          type="button"
          data-copy-code="${encoded}"
          class="rounded-md px-2 py-0.5 text-[11px] text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-white cursor-pointer"
        >复制代码</button>
      </div>
      <pre class="overflow-x-auto p-3.5 text-xs leading-relaxed font-mono m-0 border-0 bg-transparent"><code class="bg-transparent p-0 text-zinc-100">${escaped}</code></pre>
    </div>
  `;
};

marked.setOptions({
  breaks: true,
  gfm: true,
  renderer,
});

export const Markdown: Component<MarkdownProps> = (props) => {
  const htmlContent = createMemo(() => {
    try {
      return marked.parse(props.content || "") as string;
    } catch (error) {
      console.error("Markdown parsing error:", error);
      return escapeHtml(props.content || "");
    }
  });

  const handleClick = (e: MouseEvent) => {
    const target = e.target as HTMLElement | null;
    const btn = target?.closest("[data-copy-code]") as HTMLElement | null;
    if (!btn) return;
    const encoded = btn.getAttribute("data-copy-code");
    if (!encoded) return;
    const code = decodeURIComponent(encoded);
    navigator.clipboard
      .writeText(code)
      .then(() => {
        const orig = btn.textContent;
        btn.textContent = "已复制 ✓";
        toastStore.success("代码已复制到剪贴板");
        setTimeout(() => {
          btn.textContent = orig || "复制代码";
        }, 1500);
      })
      .catch(() => toastStore.error("复制失败"));
  };

  return (
    <div
      onClick={handleClick}
      class={cn(
        "markdown-content text-sm leading-relaxed break-words",
        "[&_h1]:text-xl [&_h1]:font-bold [&_h1]:mt-5 [&_h1]:mb-3 [&_h1]:text-foreground",
        "[&_h2]:text-lg [&_h2]:font-semibold [&_h2]:mt-4 [&_h2]:mb-2.5 [&_h2]:text-foreground",
        "[&_h3]:text-base [&_h3]:font-semibold [&_h3]:mt-3.5 [&_h3]:mb-2 [&_h3]:text-foreground",
        "[&_p]:my-2 [&_p]:text-foreground [&_p]:leading-relaxed",
        "[&_a]:text-primary [&_a]:underline [&_a]:underline-offset-2 [&_a]:hover:opacity-80",
        "[&_strong]:font-semibold [&_strong]:text-foreground",
        "[&_em]:italic",
        "[&_:not(pre)>code]:bg-muted [&_:not(pre)>code]:text-primary [&_:not(pre)>code]:px-1.5 [&_:not(pre)>code]:py-0.5 [&_:not(pre)>code]:rounded-md [&_:not(pre)>code]:text-[12px] [&_:not(pre)>code]:font-mono",
        "[&_ul]:list-disc [&_ul]:ml-5 [&_ul]:my-2 [&_ul]:space-y-1",
        "[&_ol]:list-decimal [&_ol]:ml-5 [&_ol]:my-2 [&_ol]:space-y-1",
        "[&_li]:text-foreground",
        "[&_blockquote]:border-l-3 [&_blockquote]:border-primary [&_blockquote]:bg-primary/5 [&_blockquote]:rounded-r-xl [&_blockquote]:pl-4 [&_blockquote]:pr-3 [&_blockquote]:py-2 [&_blockquote]:my-3 [&_blockquote]:text-muted-foreground",
        "[&_hr]:my-4 [&_hr]:border-border",
        "[&_table]:w-full [&_table]:border-collapse [&_table]:my-3 [&_table]:text-xs [&_table]:overflow-hidden [&_table]:rounded-xl [&_table]:border",
        "[&_th]:border [&_th]:border-border [&_th]:bg-muted/70 [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:font-semibold",
        "[&_td]:border [&_td]:border-border [&_td]:px-3 [&_td]:py-2",
        props.class
      )}
      innerHTML={htmlContent()}
    />
  );
};
