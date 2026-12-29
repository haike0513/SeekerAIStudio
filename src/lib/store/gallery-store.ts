/**
 * 全局创作作品画廊 Store（持久化保存生成作品、完整参数与收藏状态）
 */
import { createStore } from "solid-js";
import { makePersisted } from "@solid-primitives/storage";

export interface GeneratedArtwork {
  id: string;
  title: string;
  imageUrl: string;
  prompt: string;
  negativePrompt?: string;
  idea?: string;
  engine: "comfyui" | "sd-webui" | "cloud-api";
  model: string;
  width: number;
  height: number;
  steps: number;
  cfg: number;
  seed: number;
  favorite: boolean;
  createdAt: number;
  durationMs?: number;
}

interface GalleryState {
  items: GeneratedArtwork[];
}

const initialGalleryState: GalleryState = {
  items: [],
};

const [galleryState, setGalleryState] = makePersisted(
  createStore<GalleryState>(initialGalleryState),
  {
    name: "seeker_artwork_gallery_v1",
    serialize: (val) => {
      // 最多持久化最近 24 张，防止 localStorage 超限
      const trimmed: GalleryState = {
        items: val.items.slice(0, 24),
      };
      return JSON.stringify(trimmed);
    },
    deserialize: (raw) => {
      try {
        const parsed = JSON.parse(raw) as Partial<GalleryState>;
        return { items: Array.isArray(parsed.items) ? parsed.items : [] };
      } catch {
        return initialGalleryState;
      }
    },
  }
);

export function addArtwork(artwork: Omit<GeneratedArtwork, "id" | "createdAt" | "favorite">): GeneratedArtwork {
  const item: GeneratedArtwork = {
    ...artwork,
    id: `art-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    favorite: false,
    createdAt: Date.now(),
  };
  setGalleryState((s) => {
    s.items = [item, ...s.items].slice(0, 24);
  });
  return item;
}

export function toggleArtworkFavorite(id: string): void {
  setGalleryState((s) => {
    const found = s.items.find((i) => i.id === id);
    if (found) found.favorite = !found.favorite;
  });
}

export function removeArtwork(id: string): void {
  setGalleryState((s) => {
    s.items = s.items.filter((i) => i.id !== id);
  });
}

export function clearGallery(): void {
  setGalleryState((s) => {
    s.items = [];
  });
}

export const galleryStore = {
  get items() {
    return galleryState.items;
  },
  addArtwork,
  toggleArtworkFavorite,
  removeArtwork,
  clearGallery,
};
