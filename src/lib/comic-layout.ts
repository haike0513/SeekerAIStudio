import type { Project } from "./creative.ts";

export const arrangements = ["grid", "strips", "feature"] as const;
export const lettering = ["speech", "thought", "caption"] as const;
export interface Panel {
  id: string;
  asset: number | null;
  prompt: string;
  text: string;
  style: (typeof lettering)[number];
  x: number;
  y: number;
  size: number;
  fit: "cover" | "contain";
  focusX: number;
  focusY: number;
}
export interface ComicSheet {
  layout: (typeof arrangements)[number];
  panels: Panel[];
}
export interface ComicBook {
  pages: ComicSheet[];
  selected: string;
}

export function panel(prompt = "", asset: number | null = null): Panel {
  const [description, ...dialogue] = prompt.split("／");
  return {
    id: crypto.randomUUID(),
    asset,
    prompt: description.trim(),
    text: dialogue.join("／").trim(),
    style: "speech",
    x: 15,
    y: 12,
    size: 44,
    fit: "cover",
    focusX: 50,
    focusY: 50,
  };
}

export function paginate(
  script: string,
  files: File[],
  perPage: number,
): ComicBook {
  if (!Number.isInteger(perPage) || perPage < 1 || perPage > 4)
    throw Error("count");
  const images = files
    .map((f, i) => (f.type.startsWith("image/") ? i : -1))
    .filter((n) => n >= 0);
  const lines = script
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  const pages: ComicSheet[] = [];
  let page: ComicSheet | undefined;
  let next = 0;
  function add(line: string) {
    if (!page || page.panels.length === perPage) {
      page = { layout: "grid", panels: [] };
      pages.push(page);
    }
    page.panels.push(panel(line, images[next++] ?? null));
  }
  for (const line of lines) {
    if (/^#\s+/.test(line)) page = undefined;
    else add(line);
  }
  if (!pages.length)
    do {
      add("");
    } while (next < images.length);
  return { pages, selected: pages[0].panels[0].id };
}

export function mapPanels(book: ComicBook, fn: (p: Panel) => Panel): ComicBook {
  return {
    ...book,
    pages: book.pages.map((page) => ({ ...page, panels: page.panels.map(fn) })),
  };
}

export function remapBook(book: ComicBook, before: File[], after: File[]) {
  const index = new Map(after.map((file, i) => [file, i]));
  return mapPanels(book, (p) =>
    p.asset === null ? p : { ...p, asset: index.get(before[p.asset]) ?? null },
  );
}
export function missingArt(book: ComicBook) {
  return book.pages.reduce(
    (n, s) => n + s.panels.filter((p) => p.asset === null).length,
    0,
  );
}

export function readBook(
  input: unknown,
  project: Project,
): ComicBook | undefined {
  if (input === undefined) return;
  function check(ok: unknown): asserts ok {
    if (!ok) throw Error("comic");
  }
  function object(v: unknown) {
    check(v && typeof v === "object" && !Array.isArray(v));
    return v as Record<string, unknown>;
  }
  function number(v: unknown, min = 0, max = 100) {
    check(typeof v === "number" && Number.isFinite(v) && v >= min && v <= max);
    return v;
  }
  const { pages, selected } = object(input);
  const ids = new Set<string>();
  check(project.kind === "comic" && Array.isArray(pages) && pages.length);
  const sheets = pages.map((sheet) => {
    const raw = object(sheet);
    const layout = arrangements.find((l) => l === raw.layout);
    check(
      layout &&
        Array.isArray(raw.panels) &&
        raw.panels.length >= 1 &&
        raw.panels.length <= 4,
    );
    const panels = raw.panels.map((item): Panel => {
      const p = object(item);
      const { asset, id, prompt, text, fit } = p;
      const style = lettering.find((l) => l === p.style);
      check(typeof id === "string" && id.length > 0 && !ids.has(id));
      ids.add(id);
      check(
        asset === null ||
          (typeof asset === "number" &&
            Number.isInteger(asset) &&
            project.files[asset]?.type.startsWith("image/")),
      );
      check(
        style &&
          (fit === "cover" || fit === "contain") &&
          typeof text === "string" &&
          typeof prompt === "string",
      );
      return {
        id,
        asset,
        prompt,
        text,
        style,
        fit,
        x: number(p.x),
        y: number(p.y),
        size: number(p.size, 26, 76),
        focusX: number(p.focusX),
        focusY: number(p.focusY),
      };
    });
    return { layout, panels };
  });
  check(typeof selected === "string" && ids.has(selected));
  return { pages: sheets, selected };
}

export const paper = { width: 1600, height: 2200 };
export function frames(sheet: ComicSheet) {
  const { layout, panels } = sheet;
  const count = panels.length;
  // 以含格间距的网格分区，最后一格延展到行末。
  return panels.map((_, i) => {
    let cols = 1,
      rows = count,
      col = 0,
      row = i;
    if (layout === "grid" && count > 2) {
      rows = 2;
      row = Math.floor(i / 2);
      if (count === 4 || i < 2) {
        cols = 2;
        col = i % 2;
      }
    }
    if (layout === "feature" && count > 1) {
      rows = 2;
      row = i ? 1 : 0;
      if (i) {
        cols = count - 1;
        col = i - 1;
      }
    }
    const w = 1520 / cols,
      h = 2120 / rows;
    return { x: 52 + col * w, y: 52 + row * h, w: w - 24, h: h - 24 };
  });
}
