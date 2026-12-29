export interface ComfyAsset {
  filename: string;
  subfolder: string;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : {};
}

// 只列出输出节点保存的文件，不读取工作流输入和临时预览。
export function listOutputs(history: Record<string, unknown>) {
  const found = new Map<string, ComfyAsset>();
  for (const job of Object.values(history).reverse()) {
    for (const node of Object.values(record(record(job).outputs))) {
      for (const values of Object.values(record(node))) {
        if (!Array.isArray(values)) continue;
        for (const value of values) {
          const { filename, subfolder = "", type } = record(value);
          if (
            type !== "output" ||
            typeof filename !== "string" ||
            typeof subfolder !== "string"
          )
            continue;
          if (
            !/\.(png|jpe?g|webp|gif|avif|mp3|wav|m4a|flac|ogg|opus|mp4|mov|webm|mkv)$/i.test(
              filename,
            )
          )
            continue;
          if (
            /[\\/]/.test(filename) ||
            /(^|[\\/])\.\.([\\/]|$)|^([\\/]|[a-z]:)/i.test(subfolder)
          )
            continue;
          found.set(subfolder + "/" + filename, { filename, subfolder });
        }
      }
    }
  }
  return [...found.values()];
}
