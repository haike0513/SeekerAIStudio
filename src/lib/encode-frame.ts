import type { Project } from "./creative";
import { useI18n } from "./i18n";
const { t } = useI18n();
export async function encodeFrame(
  p: Project,
  index?: number,
  preserve = false,
) {
  if (index === undefined) return;
  const file = p.files[index];
  if (!file?.type.startsWith("image/")) throw Error(t("projects.frameMissing"));
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const factor = Math.min(1, 960 / Math.max(bitmap.width, bitmap.height));
    canvas.width = preserve
      ? Math.max(1, Math.round(bitmap.width * factor))
      : 864;
    canvas.height = preserve
      ? Math.max(1, Math.round(bitmap.height * factor))
      : 480;
    const scale = Math.max(
      canvas.width / bitmap.width,
      canvas.height / bitmap.height,
    );
    const w = bitmap.width * scale,
      h = bitmap.height * scale;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error(t("projects.failed"));
    ctx.drawImage(
      bitmap,
      (canvas.width - w) / 2,
      (canvas.height - h) / 2,
      w,
      h,
    );
    return canvas.toDataURL("image/png").split(",")[1];
  } finally {
    bitmap.close();
  }
}
