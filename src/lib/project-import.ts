import { readCast } from "./dubbing.ts";
import type JSZip from "jszip";
import { readTimeline } from "./timeline.ts";
import { readBook } from "./comic-layout.ts";
import { readPublication } from "./manuscript.ts";
import { readScenePictures, readPicturePlan } from "./picture-plan.ts";
import {
  media,
  newProject,
  referenceKinds,
  type Medium,
  type Project,
} from "./creative.ts";
import type { MediaDraft } from "./media-jobs.ts";

const MB = 1024 * 1024;
const formats: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  mp3: "audio/mpeg",
  flac: "audio/flac",
  wav: "audio/wav",
  opus: "audio/opus",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  mkv: "video/x-matroska",
};

function requireField(value: unknown): asserts value {
  if (!value) throw Error("Invalid project archive");
}
function record(value: unknown) {
  requireField(value && typeof value === "object" && !Array.isArray(value));
  return value as Record<string, unknown>;
}

// JSZip 的对象声明未列出 internalStream。逐块计量解压后的实际数据，不能只信 ZIP 头的长度。
function read(zip: JSZip, path: string, limit: number): Promise<Blob> {
  const entry = zip.file(path);
  requireField(
    entry && (!entry.unsafeOriginalName || entry.unsafeOriginalName === path),
  );
  const stream = (
    entry as JSZip.JSZipObject & {
      internalStream(
        type: "uint8array",
      ): JSZip.JSZipStreamHelper<Uint8Array<ArrayBuffer>>;
    }
  ).internalStream("uint8array");
  return new Promise((resolve, reject) => {
    let bytes = 0;
    const chunks: BlobPart[] = [];
    stream
      .on("error", reject)
      .on("data", (chunk) => {
        bytes += chunk.byteLength;
        if (bytes > limit) {
          stream.pause();
          reject(Error("Size limit"));
        } else chunks.push(chunk);
      })
      .on("end", () => resolve(new Blob(chunks)))
      .resume();
  });
}

function settings(value: unknown, files: File[]): MediaDraft | undefined {
  if (!value) return;
  const {
    kind,
    prompt,
    lyrics,
    seconds,
    seed,
    episodeId,
    firstFrame,
    lastFrame,
    replaceClipId,
    images,
  } = record(value);
  const frame = (n: unknown) =>
    typeof n === "number" &&
    Number.isInteger(n) &&
    files[n]?.type.startsWith("image/")
      ? n
      : -1;
  if (
    (kind === "music" || kind === "video") &&
    typeof prompt === "string" &&
    typeof lyrics === "string" &&
    typeof seconds === "number" &&
    typeof seed === "number"
  )
    return {
      kind,
      prompt,
      lyrics,
      seconds,
      seed,
      ...(kind === "video" && Array.isArray(images)
        ? {
            images: images.map((v) => {
              const { asset, name, kind } = record(v);
              requireField(
                typeof name === "string" &&
                  (kind === "character" ||
                    kind === "place" ||
                    kind === "style" ||
                    kind === "composition"),
              );
              return { asset: frame(asset), kind, name };
            }),
          }
        : {}),
      ...(kind === "video" && firstFrame !== undefined
        ? {
            firstFrame: frame(firstFrame),
            ...(lastFrame !== undefined ? { lastFrame: frame(lastFrame) } : {}),
            ...(typeof replaceClipId === "string" ? { replaceClipId } : {}),
          }
        : {}),
      ...(typeof episodeId === "string" ? { episodeId } : {}),
    };
}

// 只读取项目清单和本地素材。忽略包内的网页、历史任务和服务地址。
export async function restoreArchive(input: Blob): Promise<Project> {
  requireField(input.size > 0 && input.size <= 1024 * MB);
  const Zip = (await import("jszip")).default;
  const zip = await Zip.loadAsync(await input.arrayBuffer());
  const manifest = record(
    JSON.parse(await (await read(zip, "project.json", 16 * MB)).text()),
  );
  const { kind, name, author, drafts, assets, step, version } = manifest;
  requireField(version === undefined || version === 1);
  requireField(typeof kind === "string" && media.includes(kind as Medium));
  requireField(typeof name === "string" && typeof author === "string");
  requireField(
    Array.isArray(drafts) &&
      drafts.length === 4 &&
      drafts.every((x) => typeof x === "string"),
  );
  requireField(Array.isArray(assets) && assets.length <= 4096);
  const project = newProject(kind as Medium, name);
  project.author = author;
  project.cast = readCast(manifest.cast);
  if (typeof manifest.narration === "string")
    project.narration = manifest.narration;
  project.drafts = drafts;
  if (manifest.references !== undefined) {
    requireField(Array.isArray(manifest.references));
    project.references = manifest.references.map((value) => {
      const { kind, name, notes, active, asset } = record(value);
      const type = referenceKinds.find((k) => k === kind);
      requireField(
        type &&
          typeof name === "string" &&
          typeof notes === "string" &&
          typeof active === "boolean",
      );
      requireField(
        asset === undefined ||
          (typeof asset === "number" &&
            Number.isSafeInteger(asset) &&
            asset >= 0),
      );
      return {
        kind: type,
        name,
        notes,
        active,
        ...(asset !== undefined ? { asset } : {}),
      };
    });
  }
  project.step =
    typeof step === "number" && Number.isInteger(step) && step >= 0 && step <= 4
      ? step
      : 0;
  let remaining = 1024 * MB;
  for (const [i, asset] of assets.entries()) {
    const { name, path, tag, mime } = record(asset);
    requireField(
      typeof name === "string" &&
        name &&
        !/[\\/\u0000-\u001f]/.test(name) &&
        name !== "." &&
        name !== "..",
    );
    requireField(
      typeof path === "string" &&
        path.startsWith("assets/" + (i + 1) + ".") &&
        /^assets\/\d+\.[a-z0-9]+$/.test(path),
    );
    const ext = path.split(".")[1];
    const type =
      typeof mime === "string" &&
      /^(image|audio|video)\/[a-z0-9.+-]+$/.test(mime) &&
      mime !== "image/svg+xml"
        ? mime
        : tag === "audio" && ext === "webm"
          ? "audio/webm"
          : formats[ext];
    requireField(
      type &&
        type.startsWith(
          (
            { img: "image", audio: "audio", video: "video" } as Record<
              string,
              string
            >
          )[String(tag)] + "/",
        ),
    );
    const blob = await read(zip, path, remaining);
    requireField(blob.size);
    remaining -= blob.size;
    project.files.push(new File([blob], name, { type }));
  }
  for (const ref of project.references ?? [])
    if (ref.asset !== undefined)
      requireField(project.files[ref.asset]?.type.startsWith("image/"));
  project.generation = settings(manifest.generation, project.files);
  project.timeline = readTimeline(manifest.timeline, project);
  project.comic = readBook(manifest.comic, project);
  project.publication = readPublication(manifest.publication, project);
  project.scenePictures = readScenePictures(manifest.scenePictures, project);
  project.picturePlan = readPicturePlan(manifest.picturePlan);
  for (const row of project.picturePlan?.rows ?? []) {
    for (const ref of row.images ?? []) {
      if (
        ref.asset !== -1 &&
        !project.files[ref.asset]?.type.startsWith("image/")
      )
        throw Error("picture reference");
    }
  }
  return project;
}
