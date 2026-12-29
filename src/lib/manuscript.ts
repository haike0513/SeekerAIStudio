import type { Project } from "./creative.ts";
import type { Language } from "./i18n";

export interface Chapter {
  title: string;
  content: string;
}
export const styles = ["classic", "modern", "compact"] as const;
export const languages = ["zh-CN", "ja-JP", "en-US"] as const;
export interface Publication {
  subtitle: string;
  description: string;
  language: Language;
  style: (typeof styles)[number];
  cover: number | null | "auto";
}
export function publication(language: Language): Publication {
  return {
    subtitle: "",
    description: "",
    language,
    style: "classic",
    cover: "auto",
  };
}
export function eligibleCover(file?: File) {
  return file?.type === "image/jpeg" || file?.type === "image/png";
}
// 与项目包共享相对路径，只解析本项目中的静态图片，不请求外部 URL。
export function picturePath(file: File, index: number) {
  const ext = file.name.split(".").pop()?.toLowerCase();
  const suffix =
    file.type === "image/png" ? "png" : ext === "jpeg" ? "jpeg" : "jpg";
  return "assets/" + (index + 1) + "." + suffix;
}
const pictureLine =
  /^!\[([^\]\r\n]*)\]\((assets\/[1-9]\d*\.(?:png|jpe?g))\)$/gm;
export function plates(p: Project) {
  const used = new Map<string, File>();
  for (const match of p.drafts[3].matchAll(pictureLine)) {
    const index = Number(match[2].slice(7).split(".")[0]) - 1;
    const file = p.files[index];
    if (eligibleCover(file) && picturePath(file, index) === match[2])
      used.set(match[2], file);
  }
  return used;
}
export function remapPictures(p: Project, files: File[]) {
  const pictures = plates(p);
  const positions = new Map(files.map((file, i) => [file, i]));
  return p.drafts[3].replace(pictureLine, (line, caption, path) => {
    const file = pictures.get(path);
    if (!file) {
      // 不让原先无效的链接在重排后意外指向另一张图片。
      const n = Number(path.slice(7).split(".")[0]) - 1;
      return eligibleCover(files[n]) && picturePath(files[n], n) === path
        ? "\\" + line
        : line;
    }
    const index = positions.get(file);
    if (index === undefined) return chapterBody(caption);
    return "![" + caption + "](" + picturePath(file, index) + ")";
  });
}
export function coverFile(p: Project) {
  const cover = p.publication ? p.publication.cover : "auto";
  return cover === "auto"
    ? p.files.find(eligibleCover)
    : typeof cover === "number"
      ? p.files[cover]
      : undefined;
}
export function remapPublication(
  settings: Publication,
  before: File[],
  after: File[],
) {
  if (typeof settings.cover !== "number") return settings;
  const index = after.indexOf(before[settings.cover]);
  return { ...settings, cover: index < 0 ? null : index };
}
export function readPublication(
  input: unknown,
  project: Project,
): Publication | undefined {
  if (input === undefined) return;
  if (
    !input ||
    typeof input !== "object" ||
    !["novel", "ebook"].includes(project.kind)
  )
    throw Error("publication");
  const value = input as Record<string, unknown>;
  const { subtitle, description, cover } = value;
  const language = languages.find((l) => l === value.language);
  const style = styles.find((s) => s === value.style);
  if (
    typeof subtitle !== "string" ||
    typeof description !== "string" ||
    !language ||
    !style ||
    !(
      cover === null ||
      cover === "auto" ||
      (typeof cover === "number" &&
        Number.isInteger(cover) &&
        eligibleCover(project.files[cover]))
    )
  )
    throw Error("publication");
  return { subtitle, description, cover, language, style };
}

// 编辑时保留正文末尾的空白，避免按回车后光标被挪回上一行。
export function manuscript(text: string, fallback: string): Chapter[] {
  const source = text.replace(/\r\n?/g, "\n");
  const headings = [...source.matchAll(/^#[ \t]+([^\n]+)(?:\n|$)/gm)];
  if (!headings.length) return [{ title: fallback, content: source }];
  const list: Chapter[] = [];
  const preface = source.slice(0, headings[0].index);
  if (preface.trim())
    list.push({ title: fallback, content: preface.replace(/\n\n?$/, "") });
  headings.forEach((match, i) => {
    const next = headings[i + 1];
    const content = source.slice(match.index! + match[0].length, next?.index);
    list.push({
      title: match[1].trim() || fallback,
      content: next ? content.replace(/\n\n?$/, "") : content,
    });
  });
  return list;
}

export function chapterBody(body: string) {
  return body.replace(/^#(?=[ \t])/gm, "##");
}
export function outlineHeadings(text: string) {
  return [...text.matchAll(/^#[ \t]+(.+)$/gm)]
    .map((match) => match[1].trim())
    .filter(Boolean);
}

export async function readManuscript(file: File) {
  if (
    !/\.(md|markdown|txt)$/i.test(file.name) ||
    !file.size ||
    file.size > 12 * 1024 * 1024
  )
    throw Error("file");
  const bytes = await file.arrayBuffer();
  const text = new TextDecoder("utf-8", { fatal: true })
    .decode(bytes)
    .replace(/\r\n?/g, "\n");
  if (!text.trim() || text.includes("\0")) throw Error("content");
  return text;
}
export function manuscriptText(list: Chapter[]) {
  return list
    .map(
      (c) =>
        "# " +
        c.title.replace(/[\r\n]+/g, " ").trim() +
        "\n" +
        chapterBody(c.content),
    )
    .join("\n\n");
}
export function chapters(text: string, title: string) {
  return manuscript(text, title).map((c) => ({
    ...c,
    content: c.content.trim(),
  }));
}

export function chapterContext(
  p: Project,
  list: Chapter[],
  index: number,
  start: number,
  end: number,
) {
  const c = list[index];
  return {
    book: p.name,
    brief: p.drafts[0],
    setting: p.drafts[1],
    outline: p.drafts[2],
    chapter: index + 1,
    title: c.title,
    previousEnding: list[index - 1]?.content.slice(-1200),
    before: c.content.slice(Math.max(0, start - 1800), start),
    passage: c.content.slice(start, end),
    after: c.content.slice(end, end + 1200),
    followingTitle: list[index + 1]?.title,
  };
}
