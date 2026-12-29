import { sheetPng } from "./comic-render.ts";
import { mixWave, renderStems } from "./timeline-audio.ts";
import { playSequence } from "./timeline-player.ts";
import type { Project } from "./creative.ts";
import type { Language } from "./i18n";
import { missingArt } from "./comic-layout.ts";
import { inspectStory } from "./story.ts";
import { schedule, subtitles } from "./timeline.ts";
import { archive, book, portableGame } from "./project-export.ts";

function imageFiles(p: Project) {
  const refs = new Set(p.references?.map((r) => r.asset));
  return p.files.filter(
    (file, i) =>
      !refs.has(i) && /^image\/(png|jpeg|webp|gif|avif)$/.test(file.type),
  );
}
const audioFiles = (p: Project) =>
  p.files.filter((f) => f.type.startsWith("audio/"));

export function deliveryFormat(p: Project) {
  if (
    [...(p.pictureJobs ?? []), ...(p.jobs ?? [])].some(
      (j) => j.state === "waiting" || j.state === "paused",
    )
  )
    return;
  const episodes = p.timeline?.episodes;
  switch (p.kind) {
    case "image":
      return imageFiles(p).length ? "images" : undefined;
    case "novel":
    case "ebook":
      return p.drafts[3].trim() ? "EPUB" : undefined;
    case "game":
      return !inspectStory(p.drafts[3]).issues.length ? "HTML" : undefined;
    case "comic":
      return p.comic?.pages.length && !missingArt(p.comic) ? "CBZ" : undefined;
    case "music":
      return episodes?.some((e) => e.clips.length)
        ? "WAV"
        : audioFiles(p).length
          ? "tracks"
          : undefined;
    case "film":
    case "series":
      return episodes?.length &&
        episodes.every(
          (e) =>
            schedule(e.clips, true).duration &&
            e.board?.every((b) => e.clips.some((c) => c.boardId === b.id)) !==
              false,
        )
        ? "WebM"
        : undefined;
  }
}

function part(i: number, name: string) {
  const safe = Array.from(
    name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").replace(/\.{2,}/g, "_"),
  )
    .slice(0, 55)
    .join("")
    .replace(/[ .]+$/, "");
  return String(i + 1).padStart(3, "0") + "-" + safe;
}
interface DeliveryOptions {
  language: Language;
  restart: string;
  source: boolean;
  stems?: boolean;
  onStemError?: (name: string) => void;
  signal: AbortSignal;
  progress: (project: string, fraction: number) => void;
}

// 各项目先独立渲染。单项失败时不向总包写入残缺的页面或剧集。
async function render(p: Project, options: DeliveryOptions) {
  const { language, signal, restart, progress } = options;
  const format = deliveryFormat(p);
  const entries = new Map<string, Blob | string>();
  switch (format) {
    case "EPUB":
      entries.set("book.epub", await book(p, language));
      entries.set("book.html", await book(p, language, true));
      break;
    case "HTML":
      entries.set("game.html", await portableGame(p, restart));
      break;
    case "images":
    case "tracks": {
      const list = format === "images" ? imageFiles(p) : audioFiles(p);
      list.forEach((f, i) => {
        const ext = f.name.split(".").pop()?.toLowerCase();
        const fallback: Record<string, string> = {
          "audio/mpeg": "mp3",
          "audio/x-wav": "wav",
          "audio/mp4": "m4a",
        };
        const suffix = fallback[f.type] ?? f.type.split("/")[1].split(";")[0];
        const ending =
          ext &&
          /^(flac|mp3|m4a|wav|ogg|opus|webm|png|jpe?g|webp|gif|avif)$/.test(ext)
            ? ext
            : /^[a-z0-9]+$/.test(suffix)
              ? suffix
              : "bin";
        entries.set(part(i, f.name.replace(/\.[^.]+$/, "")) + "." + ending, f);
      });
      break;
    }
    case "CBZ": {
      const Zip = (await import("jszip")).default;
      const cbz = new Zip();

      const pages = p.comic!.pages;
      for (const [i, page] of pages.entries()) {
        signal.throwIfAborted();
        cbz.file(
          String(i + 1).padStart(5, "0") + ".png",
          await sheetPng(page, p.files),
        );
        progress(p.name, (i + 1) / pages.length);
      }
      entries.set("comic.cbz", await cbz.generateAsync({ type: "blob" }));
      break;
    }
    case "WebM":
    case "WAV": {
      const episodes = p.timeline!.episodes.filter((ep) => ep.clips.length);
      for (const [i, ep] of episodes.entries()) {
        signal.throwIfAborted();
        const sequence = schedule(ep.clips, format === "WebM");
        const name = part(i, ep.title);
        const update = (ratio: number) =>
          progress(p.name, (i + ratio) / episodes.length);
        const renderProgress = (value: number) =>
          update(options.stems ? value * 0.8 : value);
        if (format === "WAV") {
          entries.set(
            name + ".wav",
            await mixWave(p.files, sequence, signal, renderProgress),
          );
        } else {
          const blob = await playSequence({
            files: p.files,
            sequence,
            signal,
            video: true,
            progress: (t) => renderProgress(t / sequence.duration),
          });
          if (!blob) throw Error("video");
          entries.set(name + ".webm", blob);
          const srt = subtitles(sequence);
          if (srt) entries.set(name + ".srt", srt);
        }
        if (options.stems) {
          const label = p.name + " · " + ep.title;
          try {
            const { output, skipped } = await renderStems(
              p.files,
              sequence,
              signal,
              (n) => update(0.8 + 0.2 * n),
            );
            for (const [path, data] of output)
              if (path.endsWith(".wav"))
                entries.set(name + "-stems/" + path, data);
            if (skipped.length)
              options.onStemError?.(label + " · " + skipped.join(", "));
          } catch {
            signal.throwIfAborted();
            options.onStemError?.(label);
          }
          update(1);
        }
      }
      break;
    }
    default:
      throw Error("incomplete");
  }
  signal.throwIfAborted();
  if (options.source) entries.set("project.zip", await archive(p, restart));
  return entries;
}

export async function deliveryBundle(
  projects: Project[],
  options: DeliveryOptions,
) {
  const Zip = (await import("jszip")).default;
  const bundle = new Zip();
  const failed: string[] = [];
  let count = 0;
  for (const [i, p] of projects.entries()) {
    options.signal.throwIfAborted();
    options.progress(p.name, 0);
    try {
      const files = await render(p, options);
      options.signal.throwIfAborted();
      for (const [name, data] of files)
        bundle.file(part(i, p.name) + "/" + name, data);
      count++;
    } catch {
      options.signal.throwIfAborted();
      failed.push(p.name);
    }
    options.progress(p.name, 1);
  }
  const blob = count ? await bundle.generateAsync({ type: "blob" }) : undefined;
  options.signal.throwIfAborted();
  return { blob, failed, count };
}
