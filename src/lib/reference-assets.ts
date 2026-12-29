import type { Project, ReferenceCard } from "./creative.ts";
import type { MediaDraft } from "./media-jobs.ts";
import { referenceKey } from "./storyboard.ts";

export interface ImageReference {
  asset: number;
  kind: ReferenceCard["kind"] | "composition";
  name: string;
}

export function remapCards(
  cards: ReferenceCard[],
  before: File[],
  after: File[],
) {
  return cards.map((card) => {
    if (card.asset === undefined) return card;
    const asset = after.indexOf(before[card.asset]);
    return { ...card, asset: asset < 0 ? undefined : asset };
  });
}

// 文件在目标项目中独立持久化。复制多张引用同一素材的卡片只添加一次图片。
export function copyResources(
  to: Project,
  from: Project,
  selectedFiles: File[],
  selectedCards: ReferenceCard[],
) {
  const files = to.files.slice();
  const references = to.references?.slice() ?? [];
  function add(file: File) {
    const existing = files.indexOf(file);
    if (existing !== -1) return existing;
    files.push(file);
    return files.length - 1;
  }
  for (const file of selectedFiles) if (from.files.includes(file)) add(file);
  for (const original of selectedCards) {
    if (!from.references?.includes(original)) continue;
    const file =
      original.asset === undefined ? undefined : from.files[original.asset];
    const card = { ...original };
    if (file?.type.startsWith("image/")) card.asset = add(file);
    else delete card.asset;
    if (
      references.some(
        (r) =>
          r.kind === card.kind &&
          r.name === card.name &&
          r.notes === card.notes &&
          r.asset === card.asset,
      )
    )
      continue;
    let i = 2;
    while (references.some((r) => referenceKey(r) === referenceKey(card)))
      card.name = original.name + " (" + i++ + ")";
    references.push(card);
  }
  return { files, references };
}

// 分镜表已指定出场角色时只带对应的设定图，未绑定分镜的手动镜头使用全部启用的卡片。
export function imageReferences(
  p: Project,
  draft: MediaDraft,
): ImageReference[] {
  const episode = p.timeline?.episodes.find((ep) => ep.id === draft.episodeId);
  const clip = episode?.clips.find((c) => c.id === draft.replaceClipId);
  const shot = episode?.board?.find((s) => s.id === clip?.boardId);
  const images = cardImages(p, clip?.boardId ? (shot?.refs ?? []) : undefined);
  if (draft.firstFrame !== undefined)
    images.unshift({ kind: "composition", asset: draft.firstFrame, name: "" });
  return images;
}

export function cardImages(p: Project, refs?: readonly string[]) {
  const images: ImageReference[] = [];

  for (const card of p.references ?? []) {
    if (
      !card.active ||
      card.asset === undefined ||
      !p.files[card.asset]?.type.startsWith("image/")
    )
      continue;
    if (refs && card.kind !== "style" && !refs.includes(referenceKey(card)))
      continue;
    images.push({
      kind: card.kind,
      name: card.name.trim() || card.notes.trim(),
      asset: card.asset,
    });
  }
  return images;
}

export function referencePrompt(draft: Pick<MediaDraft, "prompt" | "images">) {
  if (!draft.images?.length) return draft.prompt;
  const labels = draft.images.map(
    (r, i) => `<Picture ${i + 1}> — ${r.kind}${r.name ? " " + r.name : ""}`,
  );
  return [...labels, draft.prompt].join("\n");
}
