/**
 * ComfyUI API 客户端
 *
 * 在 Tauri 桌面端自动通过 Rust 命令通信（无 CORS 限制），在纯浏览器环境回退原生 fetch
 */

import {
  comfyuiFetchImage,
  comfyuiGetHistory,
  comfyuiGetQueue,
  comfyuiInterrupt,
  comfyuiObjectInfo,
  comfyuiQueuePrompt,
  comfyuiSystemStats,
  isTauriRuntime,
} from "@/lib/tauri";

export interface ComfyUISystemStats {
  system?: {
    os?: string;
    comfyui_version?: string;
    python_version?: string;
    ram_total?: number;
    ram_free?: number;
  };
  devices?: Array<{
    name: string;
    type: string;
    vram_total: number;
    vram_free: number;
  }>;
}

export interface ComfyUITxt2ImgParams {
  prompt: string;
  negativePrompt?: string;
  checkpoint: string;
  width?: number;
  height?: number;
  steps?: number;
  cfg?: number;
  sampler?: string;
  scheduler?: string;
  seed?: number;
  batchSize?: number;
}

export interface ComfyUIImageOutput {
  filename: string;
  subfolder: string;
  type: string;
  dataUrl: string;
}

export interface ComfyUIGenerateResult {
  promptId: string;
  images: ComfyUIImageOutput[];
}

function normalizeUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, "");
}

/** 获取 ComfyUI 系统状态 */
export async function getComfyUISystemStats(baseUrl: string): Promise<ComfyUISystemStats> {
  const url = normalizeUrl(baseUrl);
  if (isTauriRuntime()) {
    return (await comfyuiSystemStats(url)) as ComfyUISystemStats;
  }
  const resp = await fetch(`${url}/system_stats`, { signal: AbortSignal.timeout(8000) });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return (await resp.json()) as ComfyUISystemStats;
}

/** 检测 ComfyUI 健康状态 */
export async function checkComfyUIHealth(baseUrl: string): Promise<{
  healthy: boolean;
  stats?: ComfyUISystemStats;
  error?: string;
}> {
  try {
    const stats = await getComfyUISystemStats(baseUrl);
    return { healthy: true, stats };
  } catch (error) {
    return {
      healthy: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/** 获取指定节点类型的 object_info */
export async function getComfyUIObjectInfo(
  baseUrl: string,
  nodeClass?: string
): Promise<Record<string, unknown>> {
  const url = normalizeUrl(baseUrl);
  if (isTauriRuntime()) {
    return comfyuiObjectInfo(url, nodeClass);
  }
  const endpoint = nodeClass ? `${url}/object_info/${nodeClass}` : `${url}/object_info`;
  const resp = await fetch(endpoint, { signal: AbortSignal.timeout(15000) });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return (await resp.json()) as Record<string, unknown>;
}

/** 从 object_info 中提取某节点的下拉列表选项 */
function extractInputChoices(
  info: Record<string, unknown>,
  nodeClass: string,
  inputKey: string
): string[] {
  const node = info[nodeClass] as
    | { input?: { required?: Record<string, unknown[]> } }
    | undefined;
  const field = node?.input?.required?.[inputKey];
  if (Array.isArray(field) && Array.isArray(field[0])) {
    return field[0].filter((v): v is string => typeof v === "string");
  }
  return [];
}

/** 获取可用的 Checkpoint / UNET 模型列表（自动合并标准 Checkpoint 与分体式 Diffusion UNET） */
export async function getComfyUICheckpoints(baseUrl: string): Promise<string[]> {
  const [ckptInfo, unetInfo] = await Promise.all([
    getComfyUIObjectInfo(baseUrl, "CheckpointLoaderSimple").catch(() => ({})),
    getComfyUIObjectInfo(baseUrl, "UNETLoader").catch(() => ({})),
  ]);
  const ckpts = extractInputChoices(ckptInfo, "CheckpointLoaderSimple", "ckpt_name");
  const unets = extractInputChoices(unetInfo, "UNETLoader", "unet_name").map(
    (name) => `unet:${name}`
  );
  return [...unets, ...ckpts];
}

/** 获取可用的 LoRA 列表 */
export async function getComfyUILoras(baseUrl: string): Promise<string[]> {
  const info = await getComfyUIObjectInfo(baseUrl, "LoraLoader");
  return extractInputChoices(info, "LoraLoader", "lora_name");
}

/** 获取可用的采样器与调度器列表 */
export async function getComfyUISamplers(baseUrl: string): Promise<{
  samplers: string[];
  schedulers: string[];
}> {
  const info = await getComfyUIObjectInfo(baseUrl, "KSampler");
  return {
    samplers: extractInputChoices(info, "KSampler", "sampler_name"),
    schedulers: extractInputChoices(info, "KSampler", "scheduler"),
  };
}

/** 提交 API 格式的工作流到 ComfyUI 队列 */
export async function queueComfyUIPrompt(
  baseUrl: string,
  workflow: Record<string, unknown>,
  clientId?: string
): Promise<{ prompt_id: string; number?: number }> {
  const url = normalizeUrl(baseUrl);
  if (isTauriRuntime()) {
    return comfyuiQueuePrompt(url, workflow, clientId);
  }
  const resp = await fetch(`${url}/prompt`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: workflow, ...(clientId ? { client_id: clientId } : {}) }),
  });
  if (!resp.ok) {
    throw new Error(`提交工作流失败 (HTTP ${resp.status}): ${await resp.text()}`);
  }
  return (await resp.json()) as { prompt_id: string; number?: number };
}

/** 获取 ComfyUI 历史记录 */
export async function getComfyUIHistory(
  baseUrl: string,
  promptId?: string
): Promise<Record<string, unknown>> {
  const url = normalizeUrl(baseUrl);
  if (isTauriRuntime()) {
    return comfyuiGetHistory(url, promptId);
  }
  const endpoint = promptId ? `${url}/history/${promptId}` : `${url}/history`;
  const resp = await fetch(endpoint);
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return (await resp.json()) as Record<string, unknown>;
}

/** 获取 ComfyUI 当前队列 */
export async function getComfyUIQueue(baseUrl: string): Promise<{
  queue_running?: unknown[];
  queue_pending?: unknown[];
}> {
  const url = normalizeUrl(baseUrl);
  if (isTauriRuntime()) {
    return (await comfyuiGetQueue(url)) as {
      queue_running?: unknown[];
      queue_pending?: unknown[];
    };
  }
  const resp = await fetch(`${url}/queue`);
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return (await resp.json()) as {
    queue_running?: unknown[];
    queue_pending?: unknown[];
  };
}

/** 中断当前 ComfyUI 任务 */
export async function interruptComfyUI(baseUrl: string): Promise<void> {
  const url = normalizeUrl(baseUrl);
  if (isTauriRuntime()) {
    return comfyuiInterrupt(url);
  }
  const resp = await fetch(`${url}/interrupt`, { method: "POST" });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
}

/** 拉取输出图片为 Data URL */
export async function fetchComfyUIImageDataUrl(
  baseUrl: string,
  filename: string,
  subfolder: string = "",
  type: string = "output"
): Promise<string> {
  const url = normalizeUrl(baseUrl);
  if (isTauriRuntime()) {
    return comfyuiFetchImage(url, filename, subfolder, type);
  }
  const params = new URLSearchParams({ filename, type });
  if (subfolder) params.set("subfolder", subfolder);
  const resp = await fetch(`${url}/view?${params.toString()}`);
  if (!resp.ok) throw new Error(`获取图片失败: HTTP ${resp.status}`);
  const blob = await resp.blob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

/** 构建 ComfyUI 文生图 API 工作流（自动适配标准 Checkpoint 与 Z-Image Turbo / Flux 分体式 UNET） */
export function buildComfyUITxt2ImgWorkflow(params: ComfyUITxt2ImgParams): Record<string, unknown> {
  const seed = params.seed ?? Math.floor(Math.random() * 2_147_483_647);

  // Anima 2.9B 分体式工作流（qwen_3_06b_base + qwen_image_vae + EmptySD3LatentImage）
  if (/anima/i.test(params.checkpoint)) {
    const unetName = params.checkpoint.replace(/^unet:/, "");
    return {
      "1": {
        class_type: "UNETLoader",
        inputs: { unet_name: unetName, weight_dtype: "default" },
      },
      "2": {
        class_type: "CLIPLoader",
        inputs: { clip_name: "qwen_3_06b_base.safetensors", type: "stable_diffusion" },
      },
      "3": {
        class_type: "VAELoader",
        inputs: { vae_name: "qwen_image_vae.safetensors" },
      },
      "4": {
        class_type: "CLIPTextEncode",
        inputs: { text: params.prompt, clip: ["2", 0] },
      },
      "5": {
        class_type: "CLIPTextEncode",
        inputs: {
          text:
            params.negativePrompt ??
            "worst quality, low quality, bad anatomy, blurry, watermark, signature, extra fingers, deformed",
          clip: ["2", 0],
        },
      },
      "6": {
        class_type: "EmptySD3LatentImage",
        inputs: {
          width: params.width ?? 1024,
          height: params.height ?? 1024,
          batch_size: params.batchSize ?? 1,
        },
      },
      "7": {
        class_type: "KSampler",
        inputs: {
          seed,
          steps: params.steps ?? 24,
          cfg: params.cfg ?? 4.5,
          sampler_name: params.sampler ?? "euler",
          scheduler: params.scheduler ?? "simple",
          denoise: 1.0,
          model: ["1", 0],
          positive: ["4", 0],
          negative: ["5", 0],
          latent_image: ["6", 0],
        },
      },
      "8": {
        class_type: "VAEDecode",
        inputs: { samples: ["7", 0], vae: ["3", 0] },
      },
      "9": {
        class_type: "SaveImage",
        inputs: { filename_prefix: "SeekerAI_Anima", images: ["8", 0] },
      },
    };
  }

  // 分体式 UNET 模型（如 Z-Image Turbo: unet:z_image_turbo_bf16.safetensors）
  if (params.checkpoint.startsWith("unet:") || /z_image/i.test(params.checkpoint)) {
    const unetName = params.checkpoint.replace(/^unet:/, "");
    const isZImageTurbo = /z_image.*turbo/i.test(unetName);
    return {
      "1": {
        class_type: "UNETLoader",
        inputs: { unet_name: unetName, weight_dtype: "default" },
      },
      "2": {
        class_type: "CLIPLoader",
        inputs: { clip_name: "qwen_3_4b.safetensors", type: "lumina2" },
      },
      "3": {
        class_type: "VAELoader",
        inputs: { vae_name: "ae.safetensors" },
      },
      "4": {
        class_type: "ModelSamplingAuraFlow",
        inputs: { model: ["1", 0], shift: 3.0 },
      },
      "5": {
        class_type: "CLIPTextEncode",
        inputs: { text: params.prompt, clip: ["2", 0] },
      },
      "6": {
        class_type: "ConditioningZeroOut",
        inputs: { conditioning: ["5", 0] },
      },
      "7": {
        class_type: "EmptySD3LatentImage",
        inputs: {
          width: params.width ?? 1024,
          height: params.height ?? 1024,
          batch_size: params.batchSize ?? 1,
        },
      },
      "8": {
        class_type: "KSampler",
        inputs: {
          seed,
          steps: isZImageTurbo ? Math.min(params.steps ?? 9, 12) : (params.steps ?? 20),
          cfg: isZImageTurbo ? 1.0 : (params.cfg ?? 4.0),
          sampler_name: params.sampler ?? "euler",
          scheduler: isZImageTurbo ? "simple" : (params.scheduler ?? "normal"),
          denoise: 1.0,
          model: ["4", 0],
          positive: ["5", 0],
          negative: ["6", 0],
          latent_image: ["7", 0],
        },
      },
      "9": {
        class_type: "VAEDecode",
        inputs: { samples: ["8", 0], vae: ["3", 0] },
      },
      "10": {
        class_type: "SaveImage",
        inputs: { filename_prefix: "SeekerAI", images: ["9", 0] },
      },
    };
  }

  return {
    "3": {
      class_type: "KSampler",
      inputs: {
        seed,
        steps: params.steps ?? 20,
        cfg: params.cfg ?? 7,
        sampler_name: params.sampler ?? "euler",
        scheduler: params.scheduler ?? "normal",
        denoise: 1,
        model: ["4", 0],
        positive: ["6", 0],
        negative: ["7", 0],
        latent_image: ["5", 0],
      },
    },
    "4": {
      class_type: "CheckpointLoaderSimple",
      inputs: {
        ckpt_name: params.checkpoint,
      },
    },
    "5": {
      class_type: "EmptyLatentImage",
      inputs: {
        width: params.width ?? 1024,
        height: params.height ?? 1024,
        batch_size: params.batchSize ?? 1,
      },
    },
    "6": {
      class_type: "CLIPTextEncode",
      inputs: {
        text: params.prompt,
        clip: ["4", 1],
      },
    },
    "7": {
      class_type: "CLIPTextEncode",
      inputs: {
        text: params.negativePrompt ?? "lowres, bad anatomy, blurry, watermark, text",
        clip: ["4", 1],
      },
    },
    "8": {
      class_type: "VAEDecode",
      inputs: {
        samples: ["3", 0],
        vae: ["4", 2],
      },
    },
    "9": {
      class_type: "SaveImage",
      inputs: {
        filename_prefix: "SeekerAI",
        images: ["8", 0],
      },
    },
  };
}

/** 一键提交 ComfyUI 工作流并轮询等待结果图片 */
export async function runComfyUIWorkflow(
  baseUrl: string,
  workflow: Record<string, unknown>,
  options?: {
    pollIntervalMs?: number;
    timeoutMs?: number;
    signal?: AbortSignal;
    onStatus?: (status: string) => void;
  }
): Promise<ComfyUIGenerateResult> {
  const pollIntervalMs = options?.pollIntervalMs ?? 1500;
  const timeoutMs = options?.timeoutMs ?? 180_000;

  options?.onStatus?.("正在提交 ComfyUI 工作流...");
  const { prompt_id: promptId } = await queueComfyUIPrompt(baseUrl, workflow);
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    if (options?.signal?.aborted) {
      await interruptComfyUI(baseUrl).catch(() => {});
      throw new Error("已取消 ComfyUI 生成任务");
    }

    await new Promise((r) => setTimeout(r, pollIntervalMs));
    options?.onStatus?.(`任务执行中 (${promptId.slice(0, 8)})...`);

    const history = await getComfyUIHistory(baseUrl, promptId);
    const record = history[promptId] as
      | {
          status?: { completed?: boolean; status_str?: string };
          outputs?: Record<
            string,
            { images?: Array<{ filename: string; subfolder: string; type: string }> }
          >;
        }
      | undefined;

    if (!record) continue;

    if (record.status?.status_str === "error") {
      throw new Error("ComfyUI 工作流执行出错");
    }

    const rawImages: Array<{ filename: string; subfolder: string; type: string }> = [];
    if (record.outputs) {
      for (const nodeOut of Object.values(record.outputs)) {
        if (Array.isArray(nodeOut.images)) {
          rawImages.push(...nodeOut.images);
        }
      }
    }

    if (rawImages.length > 0 || record.status?.completed) {
      options?.onStatus?.("正在拉取生成结果...");
      const images: ComfyUIImageOutput[] = [];
      for (const img of rawImages) {
        const dataUrl = await fetchComfyUIImageDataUrl(
          baseUrl,
          img.filename,
          img.subfolder || "",
          img.type || "output"
        );
        images.push({
          filename: img.filename,
          subfolder: img.subfolder || "",
          type: img.type || "output",
          dataUrl,
        });
      }
      return { promptId, images };
    }
  }

  throw new Error("等待 ComfyUI 任务结果超时");
}

/** 快捷文生图接口 */
export async function generateComfyUIImage(
  baseUrl: string,
  params: ComfyUITxt2ImgParams,
  options?: {
    signal?: AbortSignal;
    onStatus?: (status: string) => void;
  }
): Promise<ComfyUIGenerateResult> {
  const workflow = buildComfyUITxt2ImgWorkflow(params);
  return runComfyUIWorkflow(baseUrl, workflow, options);
}
