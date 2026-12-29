import { chapters, parseStory, type Project } from "./creative.ts";
import type { Language } from "./i18n";
import {
  coverFile,
  publication,
  plates,
  eligibleCover,
  picturePath,
} from "./manuscript.ts";
import { schedule, subtitles, timecode, type Episode } from "./timeline.ts";
import { sceneImages } from "./picture-plan.ts";

const escape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const page = (
  p: Project,
) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>${escape(p.name)}</title><style>
body{background:#141520;color:#fafafa;font:18px/1.85 system-ui;max-width:800px;margin:6vh auto;padding:0 5%;overflow-wrap:anywhere}
button{padding:12px 24px;border:0;border-radius:10px;margin:8px;background:#c4b5fd;cursor:pointer}
p{white-space:pre-wrap}img,audio,video{display:block;width:100%;margin:auto}small{color:#c4b5fd}
</style><small>${escape(p.author)}</small><h1>${escape(p.name)}</h1>`;

// 供分镜审阅的离线页面，仅链接本包内程序生成的相对路径。
function storyboardPage(
  p: Project,
  ep: Episode,
  assets: { path: string; tag: string }[],
) {
  let elapsed = 0;
  const clips = new Map(
    ep.clips.filter((c) => c.boardId).map((c) => [c.boardId, c]),
  );
  const shots = ep.board
    ?.map((shot, i) => {
      const clip = clips.get(shot.id);
      const file = clip && assets[clip.asset];
      const start = elapsed;
      elapsed += clip?.duration ?? shot.seconds;
      const media = !file
        ? ""
        : file.tag === "img"
          ? `<img loading="lazy" alt="" src="../../${file.path}">`
          : `<video controls preload="metadata" src="../../${file.path}"></video>`;
      return `<article><small>${String(i + 1).padStart(2, "0")} · ${timecode(start)} – ${timecode(elapsed)}</small>
      <section><div>${media}</div><div><p>${escape(shot.still)}</p><p>${escape(clip?.motion?.prompt ?? shot.motion)}</p><p><strong>${escape(clip?.caption ?? shot.caption)}</strong></p></div></section></article>`;
    })
    .join("");
  return (
    page(p) +
    `<style>
    article{break-inside:avoid;border-top:1px solid #8887;padding:1em 0}
    section{display:grid;grid-template-columns:2fr 3fr;gap:1em;align-items:start}
    p{margin:0 0 .6em} img,video{max-height:40vh;object-fit:contain}
    @media(max-width:560px){section{display:block}}
    @media print{body,small{color:#111;background:white;font-size:11pt}}
  </style><h2>${escape(ep.title)}</h2>${shots}`
  );
}

interface StoryMedia {
  images: string[];
  audio?: string;
}

export function game(
  p: Project,
  restart: string,
  media: StoryMedia = { images: [] },
) {
  const data = JSON.stringify([
    parseStory(p.drafts[3]),
    restart,
    media,
  ]).replace(/</g, "\\u003c");
  return (
    page(p) +
    `<main></main><script>
const [story,restart,media]=${data};
if(media.audio){
  const track=document.createElement("audio");
  track.src=media.audio;
  track.controls=true;
  track.loop=true;
  document.querySelector("main").before(track);
}
function play(scene){
  const main=document.querySelector("main");
  const text=document.createElement("p");
  text.textContent=scene.body;
  main.replaceChildren(text);
  const src=media.images[story.indexOf(scene)];
  if(src){
    const image=new Image();
    image.src=src;
    image.alt=scene.name;
    image.style.cssText="max-height:45vh;object-fit:contain";
    main.prepend(image);
  }
  const choices=scene.choices.length?scene.choices:[{label:restart,target:story[0].name}];
  for(const choice of choices){
    const button=document.createElement("button");
    button.textContent=choice.label;
    button.onclick=()=>play(story.find(s=>s.name===choice.target));
    main.append(button);
  }
}
play(story[0]);
</script>`
  );
}

function embedded(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export async function portableGame(p: Project, restart: string) {
  const scenes = parseStory(p.drafts[3]);
  const images = sceneImages(
    p,
    scenes.map((s) => s.name),
  );
  const audio = p.files.find((f) => f.type.startsWith("audio/"));
  return game(p, restart, {
    images: await Promise.all(
      images.map((i) => (i === undefined ? "" : embedded(p.files[i]))),
    ),
    audio: audio && (await embedded(audio)),
  });
}

export async function book(p: Project, language: Language, html = false) {
  const { exportToEpub, readingCopy } =
    await import("../features/novel/stores/epub-export.ts");
  const now = Date.now();
  const cover = coverFile(p);
  const profile = p.publication ?? publication(language);
  return (html ? readingCopy : exportToEpub)(
    {
      id: p.id,
      metadata: {
        title: p.name,
        author: p.author,
        language: profile.language,
        subtitle: profile.subtitle,
        genre: "other",
        description: profile.description,
        tags: [],
        createdAt: now,
        updatedAt: now,
      },
      idea: { premise: "", setting: "", conflict: "", theme: "" },
      characters: [],
      outline: [],
      currentChapterId: null,
      status: "completed",
      writingStyle: "popular",
      chapters: chapters(p.drafts[3], p.name).map(
        ({ title, content }, order) => ({
          id: String(order),
          outlineId: "",
          title,
          content,
          order,
          status: "final",
          wordCount: content.length,
          lastModified: now,
        }),
      ),
    },
    {
      style: profile.style,
      illustrations: await Promise.all(
        [...plates(p)].map(async ([path, file]) => ({
          path,
          type:
            file.type === "image/png"
              ? ("image/png" as const)
              : ("image/jpeg" as const),
          data: new Uint8Array(await file.arrayBuffer()),
        })),
      ),
      cover: cover && {
        type: cover.type === "image/png" ? "image/png" : "image/jpeg",
        data: new Uint8Array(await cover.arrayBuffer()),
      },
    },
  );
}

export async function comic(files: File[]) {
  const Zip = (await import("jszip")).default;
  const zip = new Zip();
  const images = files.filter((f) => f.type.startsWith("image/"));
  if (!images.length) throw Error("empty");
  images.forEach((file, i) => {
    const ext = file.type.split("/")[1];
    if (!/^(jpeg|png|gif|webp|avif)$/.test(ext)) throw Error("format");
    zip.file(String(i + 1).padStart(5, "0") + "." + ext, file);
  });
  return zip.generateAsync({ type: "blob" });
}

export async function archive(p: Project, restart: string) {
  const Zip = (await import("jszip")).default;
  const zip = new Zip();
  const assets = p.files.map((file, i) => {
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    const safe =
      /^(png|jpe?g|webp|gif|avif|mp3|wav|m4a|flac|ogg|opus|mp4|mov|webm|mkv)$/.test(
        ext,
      );
    const path = eligibleCover(file)
      ? picturePath(file, i)
      : "assets/" + (i + 1) + "." + (safe ? ext : "bin");
    zip.file(path, file);
    const tag = file.type.startsWith("image/")
      ? "img"
      : file.type.startsWith("audio/")
        ? "audio"
        : "video";
    return { path, tag, name: file.name, mime: file.type };
  });
  const { id, name, author, kind, step, drafts, generation, timeline } = p;
  zip.file(
    "project.json",
    JSON.stringify(
      {
        version: 1,
        id,
        name,
        author,
        kind,
        step,
        drafts,
        references: p.references,
        cast: p.cast,
        narration: p.narration,
        comic: p.comic,
        scenePictures: p.scenePictures,
        picturePlan: p.picturePlan,
        publication: p.publication,
        generation,
        assets,
        timeline,
      },
      null,
      2,
    ),
  );
  p.drafts.forEach((s, i) => zip.file(i + 1 + ".md", s));
  timeline?.episodes.forEach((episode, i) => {
    const folder = "edits/" + String(i + 1).padStart(3, "0");
    zip.file(folder + "/script.md", episode.script);
    if (episode.board?.length)
      zip.file(folder + "/storyboard.html", storyboardPage(p, episode, assets));
    const srt = subtitles(schedule(episode.clips, true));
    if (srt) zip.file(folder + "/captions.srt", srt);
  });
  const viewer = assets
    .map(({ path, tag }) =>
      tag === "img"
        ? `<img src="${path}" alt="">`
        : `<${tag} controls preload="metadata" src="${path}"></${tag}>`,
    )
    .join("");
  zip.file(
    "index.html",
    page(p) +
      viewer +
      (assets.length ? "" : "<p>" + escape(p.drafts[3]) + "</p>") +
      `<script>const tracks=[...document.querySelectorAll("video,audio")];
    tracks.forEach((track,i)=>track.onended=()=>tracks[i+1]?.play())</script>`,
  );
  if (p.kind === "game" && p.drafts[3].trim()) {
    try {
      zip.file(
        "game.html",
        game(p, restart, {
          images: sceneImages(
            p,
            parseStory(p.drafts[3]).map((s) => s.name),
          ).map((i) => (i === undefined ? "" : assets[i].path)),
          audio: assets.find((a) => a.tag === "audio")?.path,
        }),
      );
    } catch {
      /* 保留未完成的脚本供后续编辑 */
    }
  }
  return zip.generateAsync({ type: "blob" });
}

export function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name.replace(/[\\/:*?"<>|]/g, "_");
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
