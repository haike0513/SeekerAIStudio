/**
 * Stable Diffusion WebUI / Forge (Automatic1111) API 客户端
 */

import { checkServiceHealth, isTauriRuntime, proxyHttpRequest } from "@/lib/tauri";

export interface SDWebUIModel {
  title: string;
  model_name: string;
  hash?: string;
}

export interface SDWebUITxt2ImgParams {
  prompt: string;
  negative_prompt?: string;
  width?: number;
  height?: number;
  steps?: number;
  cfg_scale?: number;
  sampler_name?: string;
  seed?: number;
  batch_size?: number;
}

export interface SDWebUITxt2ImgResult {
  images: string[]; // data:image/png;base64,...
  info?: string;
}

function normalizeUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, "");
}

function buildHeaders(apiKey?: string): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (apiKey?.trim()) {
    headers["Authorization"] = `Bearer ${apiKey.trim()}`;
  }
  return headers;
}

/** 检测 SD WebUI 连通性 */
export async function checkSDWebUIHealth(
  baseUrl: string,
  apiKey?: string
): Promise<{ healthy: boolean; latencyMs?: number; error?: string }> {
  const url = `${normalizeUrl(baseUrl)}/sdapi/v1/sd-models`;
  const headers = buildHeaders(apiKey);

  try {
    if (isTauriRuntime()) {
      const res = await checkServiceHealth(url, headers, 6000);
      return res.healthy
        ? { healthy: true, latencyMs: res.latency_ms }
        : { healthy: false, latencyMs: res.latency_ms, error: res.message };
    }
    const started = performance.now();
    const resp = await fetch(url, { headers, signal: AbortSignal.timeout(6000) });
    const latencyMs = Math.round(performance.now() - started);
    if (!resp.ok) return { healthy: false, latencyMs, error: `HTTP ${resp.status}` };
    return { healthy: true, latencyMs };
  } catch (error) {
    return {
      healthy: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/** 获取已安装模型列表 */
export async function getSDWebUIModels(
  baseUrl: string,
  apiKey?: string
): Promise<SDWebUIModel[]> {
  const url = `${normalizeUrl(baseUrl)}/sdapi/v1/sd-models`;
  const headers = buildHeaders(apiKey);

  if (isTauriRuntime()) {
    const res = await proxyHttpRequest({ url, method: "GET", headers, timeout_ms: 10000 });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return JSON.parse(res.body) as SDWebUIModel[];
  }

  const resp = await fetch(url, { headers, signal: AbortSignal.timeout(10000) });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return (await resp.json()) as SDWebUIModel[];
}

/** 调用 SD WebUI 文生图接口 */
export async function generateSDWebUIImage(
  baseUrl: string,
  params: SDWebUITxt2ImgParams,
  apiKey?: string
): Promise<SDWebUITxt2ImgResult> {
  const url = `${normalizeUrl(baseUrl)}/sdapi/v1/txt2img`;
  const headers = buildHeaders(apiKey);
  const payload = {
    prompt: params.prompt,
    negative_prompt: params.negative_prompt ?? "lowres, bad anatomy, blurry",
    width: params.width ?? 1024,
    height: params.height ?? 1024,
    steps: params.steps ?? 20,
    cfg_scale: params.cfg_scale ?? 7,
    sampler_name: params.sampler_name ?? "Euler a",
    seed: params.seed ?? -1,
    batch_size: params.batch_size ?? 1,
  };

  let data: { images?: string[]; info?: string };
  if (isTauriRuntime()) {
    const res = await proxyHttpRequest({
      url,
      method: "POST",
      headers,
      body: payload,
      timeout_ms: 180_000,
    });
    if (!res.ok) throw new Error(`SD WebUI 生成失败 (HTTP ${res.status}): ${res.body}`);
    data = JSON.parse(res.body);
  } else {
    const resp = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
    if (!resp.ok) throw new Error(`SD WebUI 生成失败 (HTTP ${resp.status})`);
    data = await resp.json();
  }

  return {
    images: (data.images || []).map((b64) =>
      b64.startsWith("data:") ? b64 : `data:image/png;base64,${b64}`
    ),
    info: data.info,
  };
}
