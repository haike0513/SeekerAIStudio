import type { MediaDraft, MediaJob } from "./media-jobs";
import type { Timeline } from "./timeline";
import type { ComicBook } from "./comic-layout";
import type { Publication } from "./manuscript";
import type { PicturePlan, PictureJob } from "./picture-plan";

export const media = [
  "image",
  "novel",
  "music",
  "film",
  "series",
  "game",
  "comic",
  "ebook",
] as const;
export type Medium = (typeof media)[number];

export const referenceKinds = ["character", "place", "style"] as const;
export interface ReferenceCard {
  kind: (typeof referenceKinds)[number];
  name: string;
  notes: string;
  active: boolean;
  asset?: number;
}

export function activeReferences(p: Project) {
  return (
    p.references
      ?.filter(
        (card) =>
          card.active &&
          (card.notes.trim() || (card.asset !== undefined && card.name.trim())),
      )
      .map(({ kind, name, notes }) => ({ kind, name, notes })) ?? []
  );
}

export function visualPrompt(p: Project, text: string) {
  if (!text.trim()) return text;
  return [
    text,
    ...activeReferences(p).map((card) =>
      [card.name.trim(), card.notes.trim()].filter(Boolean).join(" — "),
    ),
  ].join("\n\n");
}

export interface Project {
  id: string;
  name: string;
  author: string;
  kind: Medium;
  drafts: string[];
  files: File[];
  cast?: import("./dubbing").Casting[];
  narration?: string;
  generation?: MediaDraft;
  jobs?: MediaJob[];
  adaptations?: import("./adaptation").AdaptationBatch;
  picturePlan?: PicturePlan;
  pictureJobs?: PictureJob[];
  scenePictures?: Array<{ name: string; asset: number }>;
  timeline?: Timeline;
  comic?: ComicBook;
  publication?: Publication;
  references?: ReferenceCard[];
  step: number;
}

export function newProject(
  kind: Medium,
  name: string,
  source?: Project,
): Project {
  return {
    id: crypto.randomUUID(),
    name: name.trim(),
    kind,
    step: 0,
    author: source?.author ?? "",
    drafts: [source?.drafts.filter(Boolean).join("\n\n") ?? "", "", "", ""],
    files: source?.files.slice() ?? [],
    cast: source?.cast?.map((part) => ({ ...part })),
    references: source?.references?.map((card) => ({ ...card })),
  };
}

export function bookEdition(source: Project) {
  const copy = newProject("ebook", source.name, source);
  copy.drafts = source.drafts.slice();
  copy.publication = source.publication && { ...source.publication };
  copy.step = 4;
  return copy;
}

export { chapters } from "./manuscript.ts";

export { parseStory } from "./story.ts";

export function reorder<T>(items: T[], index: number, offset: number) {
  const copy = items.slice();
  const next = index + offset;
  if (index >= 0 && index < copy.length && next >= 0 && next < copy.length)
    copy.splice(next, 0, ...copy.splice(index, 1));
  return copy;
}
