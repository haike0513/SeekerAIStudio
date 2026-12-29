import { frames, paper, type Panel, type ComicSheet } from "./comic-layout.ts";

type Context = CanvasRenderingContext2D;
type Frame = ReturnType<typeof frames>[number];

function typeset(ctx: Context, p: Panel, r: Frame) {
  if (!p.text.trim()) return true;
  const pad = 26,
    max = r.w - 96;
  const lines: string[] = [];
  ctx.font = "600 " + p.size + "px system-ui, sans-serif";
  const leading = p.size * 1.35;
  for (const para of p.text.split(/\r?\n/)) {
    let line = "";
    for (const char of para) {
      if (line && ctx.measureText(line + char).width > max) {
        lines.push(line);
        line = "";
        if (lines.length * leading > r.h) return false;
      }
      line += char;
    }
    lines.push(line);
    if (lines.length * leading > r.h) return false;
  }
  const w =
    Math.max(100, ...lines.map((s) => ctx.measureText(s).width)) + 2 * pad;
  const h = lines.length * leading + 2 * pad;
  if (h > r.h - 110) return false;
  const x = r.x + 22 + ((r.w - w - 44) * p.x) / 100,
    y = r.y + 22 + ((r.h - h - 88) * p.y) / 100;
  ctx.fillStyle = p.style === "caption" ? "#fff4ce" : "white";
  ctx.strokeStyle = "#15151a";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, p.style === "caption" ? 2 : Math.min(h / 2, 55));
  ctx.fill();
  ctx.stroke();
  const tip = x + w * 0.55;
  if (p.style === "speech") {
    ctx.beginPath();
    ctx.moveTo(tip - 20, y + h - 4);
    ctx.lineTo(tip - 32, y + h + 43);
    ctx.lineTo(tip + 20, y + h - 4);
    ctx.stroke();
    ctx.fill();
  } else if (p.style === "thought") {
    for (const [dx, dy, radius] of [
      [0, 18, 11],
      [-19, 40, 6],
    ]) {
      ctx.beginPath();
      ctx.arc(tip + dx, y + h + dy, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.fillStyle = "#121216";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  lines.forEach((line, i) =>
    ctx.fillText(line, x + w / 2, y + pad + leading * (i + 0.5)),
  );
  return true;
}

export function paintSheet(
  canvas: HTMLCanvasElement,
  sheet: ComicSheet,
  images: Map<number, ImageBitmap>,
) {
  canvas.width = paper.width;
  canvas.height = paper.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("canvas");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, paper.width, paper.height);
  const overflow: number[] = [];
  frames(sheet).forEach((r, i) => {
    const p = sheet.panels[i];
    ctx.save();
    ctx.beginPath();
    ctx.rect(r.x, r.y, r.w, r.h);
    ctx.clip();
    const img = p.asset === null ? undefined : images.get(p.asset);
    if (img) {
      const scale = (p.fit === "cover" ? Math.max : Math.min)(
        r.w / img.width,
        r.h / img.height,
      );
      const w = img.width * scale,
        h = img.height * scale;
      ctx.drawImage(
        img,
        r.x + ((r.w - w) * p.focusX) / 100,
        r.y + ((r.h - h) * p.focusY) / 100,
        w,
        h,
      );
    } else {
      ctx.fillStyle = "#eff0f5";
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.fillStyle = "#9297a6";
      ctx.font = "700 96px system-ui";
      ctx.textAlign = "center";
      ctx.fillText(
        String(i + 1).padStart(2, "0"),
        r.x + r.w / 2,
        r.y + r.h / 2 + 34,
      );
    }
    if (!typeset(ctx, p, r)) overflow.push(i + 1);
    ctx.restore();
    ctx.strokeStyle = "#181822";
    ctx.lineWidth = 7;
    ctx.strokeRect(r.x, r.y, r.w, r.h);
  });
  return overflow;
}

export async function decodeSheet(sheet: ComicSheet, files: File[]) {
  const images = new Map<number, ImageBitmap>();
  try {
    for (const p of sheet.panels) {
      if (p.asset !== null && !images.has(p.asset))
        images.set(p.asset, await createImageBitmap(files[p.asset]));
    }
    return images;
  } catch (error) {
    images.forEach((img) => img.close());
    throw error;
  }
}

export async function sheetPng(sheet: ComicSheet, files: File[]) {
  if (sheet.panels.some((p) => p.asset === null)) throw Error("empty");
  const canvas = document.createElement("canvas");
  const images = await decodeSheet(sheet, files);
  try {
    if (paintSheet(canvas, sheet, images).length) throw Error("overflow");
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(Error("png"))),
        "image/png",
      ),
    );
  } finally {
    images.forEach((img) => img.close());
    canvas.width = canvas.height = 0;
  }
}
