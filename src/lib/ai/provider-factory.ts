/**
 * AI Provider Factory
 *
 * 根据配置动态创建 AI SDK v7 provider 实例，全面走 API 接口（云端 + 本地网关）
 */

import { createOpenAI } from "@ai-sdk/openai";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogle } from "@ai-sdk/google";
import { createDeepSeek } from "@ai-sdk/deepseek";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";
import { getProvider, parseFullModelId, type ProviderConfig } from "@/lib/store";
import { checkServiceHealth, isTauriRuntime, proxyHttpRequest } from "@/lib/tauri";

// 通用 Provider 类型
type ProviderInstance =
  | ReturnType<typeof createOpenAI>
  | ReturnType<typeof createAnthropic>
  | ReturnType<typeof createGoogle>
  | ReturnType<typeof createDeepSeek>
  | ReturnType<typeof createOpenAICompatible>;

// Provider 实例缓存
const providerCache = new Map<string, ProviderInstance>();

/** 去除末尾斜杠 */
function stripTrailingSlash(url?: string): string {
  return (url || "").trim().replace(/\/+$/, "");
}

/** 创建 OpenAI Provider */
function createOpenAIProvider(config: ProviderConfig): ProviderInstance {
  return createOpenAI({
    apiKey: config.apiKey || "",
    baseURL: stripTrailingSlash(config.baseUrl) || undefined,
  });
}

/** 创建 Anthropic Provider（原生 @ai-sdk/anthropic） */
function createAnthropicProvider(config: ProviderConfig): ProviderInstance {
  return createAnthropic({
    apiKey: config.apiKey || "",
    baseURL: stripTrailingSlash(config.baseUrl) || undefined,
  });
}

/** 创建 Google Gemini Provider（原生 @ai-sdk/google） */
function createGoogleProvider(config: ProviderConfig): ProviderInstance {
  return createGoogle({
    apiKey: config.apiKey || "",
    baseURL: stripTrailingSlash(config.baseUrl) || undefined,
  });
}

/** 创建 DeepSeek Provider（原生 @ai-sdk/deepseek） */
function createDeepSeekProvider(config: ProviderConfig): ProviderInstance {
  return createDeepSeek({
    apiKey: config.apiKey || "",
    baseURL: stripTrailingSlash(config.baseUrl) || undefined,
  });
}

/** 创建 Ollama Provider (OpenAI Compatible) */
function createOllamaProvider(config: ProviderConfig): ProviderInstance {
  const base = stripTrailingSlash(config.baseUrl) || "http://localhost:11434";
  const baseURL = base.endsWith("/v1") ? base : `${base}/v1`;
  return createOpenAICompatible({
    name: "ollama",
    baseURL,
  });
}

/** 创建 LM Studio Provider (OpenAI Compatible) */
function createLMStudioProvider(config: ProviderConfig): ProviderInstance {
  const base = stripTrailingSlash(config.baseUrl) || "http://127.0.0.1:1234/v1";
  const baseURL = base.endsWith("/v1") ? base : `${base}/v1`;
  return createOpenAICompatible({
    name: "lmstudio",
    baseURL,
    apiKey: config.apiKey || "lm-studio",
  });
}

/** 创建 OpenAI Compatible Provider (OpenRouter, SiliconFlow, DashScope, Moonshot, 自定义网关等) */
function createOpenAICompatibleProvider(config: ProviderConfig): ProviderInstance {
  return createOpenAICompatible({
    name: config.id,
    baseURL: stripTrailingSlash(config.baseUrl),
    apiKey: config.apiKey || undefined,
  });
}

/** 获取或创建 Provider 实例 */
export function getOrCreateProvider(providerId: string): ProviderInstance | null {
  if (providerCache.has(providerId)) {
    return providerCache.get(providerId)!;
  }

  const config = getProvider(providerId);
  if (!config || !config.enabled) {
    console.warn(`Provider "${providerId}" not found or disabled`);
    return null;
  }

  let provider: ProviderInstance | null = null;

  switch (config.type) {
    case "openai":
      provider = createOpenAIProvider(config);
      break;
    case "anthropic":
      provider = createAnthropicProvider(config);
      break;
    case "google":
      provider = createGoogleProvider(config);
      break;
    case "deepseek":
      provider = createDeepSeekProvider(config);
      break;
    case "ollama":
      provider = createOllamaProvider(config);
      break;
    case "lmstudio":
      provider = createLMStudioProvider(config);
      break;
    case "openai-compatible":
      provider = createOpenAICompatibleProvider(config);
      break;
    default:
      console.error(`Unknown provider type: ${config.type}`);
      return null;
  }

  if (provider) {
    providerCache.set(providerId, provider);
  }

  return provider;
}

export type LanguageModelInstance = LanguageModel;

/**
 * 获取语言模型实例
 * @param fullModelId - 完整模型 ID (格式: providerId:modelId)
 */
export function getLanguageModel(fullModelId: string): LanguageModelInstance | null {
  const parsed = parseFullModelId(fullModelId);
  if (!parsed) {
    console.error("Invalid model ID format:", fullModelId);
    return null;
  }

  const provider = getOrCreateProvider(parsed.providerId);
  if (!provider) {
    return null;
  }

  try {
    return (provider as (modelId: string) => LanguageModelInstance)(parsed.modelId);
  } catch (error) {
    console.error("Failed to create language model:", error);
    return null;
  }
}

/** 清除 Provider 缓存 */
export function clearProviderCache(providerId?: string): void {
  if (providerId) {
    providerCache.delete(providerId);
  } else {
    providerCache.clear();
  }
}

/** 验证并测试 Provider 连通性 */
export async function validateProviderConfig(config: ProviderConfig): Promise<{
  valid: boolean;
  latencyMs?: number;
  error?: string;
}> {
  try {
    if (["openai", "anthropic", "google", "deepseek", "openai-compatible"].includes(config.type)) {
      if (!config.apiKey?.trim()) {
        return { valid: false, error: "API Key 未配置" };
      }
    }

    let checkUrl = "";
    const headers: Record<string, string> = {};

    if (config.type === "ollama") {
      const base = stripTrailingSlash(config.baseUrl) || "http://localhost:11434";
      checkUrl = `${base}/api/tags`;
    } else if (config.type === "lmstudio") {
      const base = stripTrailingSlash(config.baseUrl) || "http://127.0.0.1:1234/v1";
      checkUrl = base.endsWith("/v1") ? `${base}/models` : `${base}/v1/models`;
    } else if (config.type === "google") {
      const base = stripTrailingSlash(config.baseUrl) || "https://generativelanguage.googleapis.com/v1beta";
      checkUrl = `${base}/models?key=${encodeURIComponent(config.apiKey || "")}`;
    } else if (config.type === "anthropic") {
      const base = stripTrailingSlash(config.baseUrl) || "https://api.anthropic.com/v1";
      checkUrl = `${base}/models`;
      if (config.apiKey) {
        headers["x-api-key"] = config.apiKey;
        headers["anthropic-version"] = "2023-06-01";
      }
    } else {
      const base = stripTrailingSlash(config.baseUrl) || "https://api.openai.com/v1";
      checkUrl = `${base}/models`;
      if (config.apiKey) {
        headers["Authorization"] = `Bearer ${config.apiKey}`;
      }
    }

    if (isTauriRuntime()) {
      const res = await checkServiceHealth(checkUrl, headers, 8000);
      return res.healthy
        ? { valid: true, latencyMs: res.latency_ms }
        : { valid: false, latencyMs: res.latency_ms, error: res.message };
    }

    const started = performance.now();
    const response = await fetch(checkUrl, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(8000),
    });
    const latencyMs = Math.round(performance.now() - started);
    if (!response.ok) {
      return { valid: false, latencyMs, error: `HTTP ${response.status}` };
    }
    return { valid: true, latencyMs };
  } catch (error) {
    return { valid: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/** 从 OpenAI 兼容接口（OpenAI / DeepSeek / OpenRouter / 硅基流动 / LM Studio 等）拉取模型列表 */
export async function fetchOpenAICompatibleModels(
  baseUrl: string,
  apiKey?: string
): Promise<string[]> {
  const base = stripTrailingSlash(baseUrl);
  if (!base) return [];
  const url = base.endsWith("/models") ? base : `${base}/models`;
  const headers: Record<string, string> = {};
  if (apiKey?.trim()) {
    headers["Authorization"] = `Bearer ${apiKey.trim()}`;
  }

  try {
    let data: { data?: Array<{ id: string }> };
    if (isTauriRuntime()) {
      const res = await proxyHttpRequest({ url, method: "GET", headers, timeout_ms: 10000 });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      data = JSON.parse(res.body);
    } else {
      const resp = await fetch(url, { headers, signal: AbortSignal.timeout(10000) });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      data = await resp.json();
    }
    return Array.isArray(data.data) ? data.data.map((m) => m.id).filter(Boolean) : [];
  } catch (error) {
    console.error("Failed to fetch remote models:", error);
    return [];
  }
}

/** 获取 Ollama 可用模型列表 */
export async function fetchOllamaModels(baseUrl?: string): Promise<string[]> {
  try {
    const url = `${stripTrailingSlash(baseUrl) || "http://localhost:11434"}/api/tags`;
    if (isTauriRuntime()) {
      const res = await proxyHttpRequest({ url, method: "GET", timeout_ms: 5000 });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = JSON.parse(res.body) as { models?: Array<{ name: string }> };
      return data.models?.map((m) => m.name) || [];
    }

    const response = await fetch(url, {
      method: "GET",
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const data = (await response.json()) as { models?: Array<{ name: string }> };
    return data.models?.map((m) => m.name) || [];
  } catch (error) {
    console.error("Failed to fetch Ollama models:", error);
    return [];
  }
}

/** 检测本地 API 服务状态（Ollama & LM Studio） */
export async function checkLocalServices(): Promise<{
  ollama: { available: boolean; models: string[] };
  lmstudio: { available: boolean; models: string[] };
}> {
  const [ollamaModels, lmstudioModels] = await Promise.all([
    fetchOllamaModels(),
    fetchOpenAICompatibleModels("http://127.0.0.1:1234/v1"),
  ]);

  return {
    ollama: {
      available: ollamaModels.length > 0,
      models: ollamaModels,
    },
    lmstudio: {
      available: lmstudioModels.length > 0,
      models: lmstudioModels,
    },
  };
}
