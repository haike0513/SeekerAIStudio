/**
 * Model Store - 大模型 API 提供商与模型配置状态管理（SolidJS 2.0）
 */

import { createStore } from "solid-js";
import { makePersisted } from "@solid-primitives/storage";

export type ProviderType =
  | "openai"
  | "anthropic"
  | "google"
  | "deepseek"
  | "ollama"
  | "lmstudio"
  | "openai-compatible";

export interface ModelInfo {
  id: string;
  name: string;
  description?: string;
  contextLength?: number;
  inputCost?: number;
  outputCost?: number;
  capabilities?: ("chat" | "vision" | "tools" | "embedding" | "reasoning" | "image")[];
  isDefault?: boolean;
}

export interface ProviderConfig {
  id: string;
  name: string;
  type: ProviderType;
  baseUrl?: string;
  apiKey?: string;
  enabled: boolean;
  isLocal: boolean;
  models: ModelInfo[];
  customModels?: string[];
}

export interface ModelStoreState {
  providers: ProviderConfig[];
  defaultProviderId: string;
  defaultModelId: string;
  recentModels: string[];
}

export const defaultProviders: ProviderConfig[] = [
  {
    id: "openai",
    name: "OpenAI",
    type: "openai",
    baseUrl: "https://api.openai.com/v1",
    apiKey: "",
    enabled: true,
    isLocal: false,
    models: [
      { id: "gpt-4.1", name: "GPT-4.1", contextLength: 1000000, inputCost: 2, outputCost: 8, capabilities: ["chat", "vision", "tools"], isDefault: true },
      { id: "gpt-4.1-mini", name: "GPT-4.1 Mini", contextLength: 1000000, inputCost: 0.4, outputCost: 1.6, capabilities: ["chat", "vision", "tools"] },
      { id: "gpt-4o", name: "GPT-4o", contextLength: 128000, inputCost: 2.5, outputCost: 10, capabilities: ["chat", "vision", "tools"] },
      { id: "o4-mini", name: "o4-mini", contextLength: 200000, inputCost: 1.1, outputCost: 4.4, capabilities: ["chat", "vision", "tools", "reasoning"] },
      { id: "o3", name: "o3", contextLength: 200000, inputCost: 2, outputCost: 8, capabilities: ["chat", "vision", "tools", "reasoning"] },
    ],
  },
  {
    id: "anthropic",
    name: "Anthropic",
    type: "anthropic",
    baseUrl: "https://api.anthropic.com/v1",
    apiKey: "",
    enabled: true,
    isLocal: false,
    models: [
      { id: "claude-sonnet-4-20250514", name: "Claude Sonnet 4", contextLength: 200000, inputCost: 3, outputCost: 15, capabilities: ["chat", "vision", "tools", "reasoning"], isDefault: true },
      { id: "claude-3-7-sonnet-20250219", name: "Claude 3.7 Sonnet", contextLength: 200000, inputCost: 3, outputCost: 15, capabilities: ["chat", "vision", "tools", "reasoning"] },
      { id: "claude-3-5-haiku-20241022", name: "Claude 3.5 Haiku", contextLength: 200000, inputCost: 0.8, outputCost: 4, capabilities: ["chat", "vision", "tools"] },
    ],
  },
  {
    id: "google",
    name: "Google Gemini",
    type: "google",
    apiKey: "",
    enabled: true,
    isLocal: false,
    models: [
      { id: "gemini-2.5-flash", name: "Gemini 2.5 Flash", contextLength: 1000000, capabilities: ["chat", "vision", "tools", "reasoning"], isDefault: true },
      { id: "gemini-2.5-pro", name: "Gemini 2.5 Pro", contextLength: 1000000, capabilities: ["chat", "vision", "tools", "reasoning"] },
      { id: "gemini-2.0-flash", name: "Gemini 2.0 Flash", contextLength: 1000000, capabilities: ["chat", "vision", "tools"] },
    ],
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    type: "deepseek",
    baseUrl: "https://api.deepseek.com/v1",
    apiKey: "",
    enabled: true,
    isLocal: false,
    models: [
      { id: "deepseek-chat", name: "DeepSeek Chat", contextLength: 128000, inputCost: 0.27, outputCost: 1.1, capabilities: ["chat", "tools"], isDefault: true },
      { id: "deepseek-reasoner", name: "DeepSeek Reasoner", contextLength: 128000, inputCost: 0.55, outputCost: 2.19, capabilities: ["chat", "reasoning"] },
    ],
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    type: "openai-compatible",
    baseUrl: "https://openrouter.ai/api/v1",
    apiKey: "",
    enabled: false,
    isLocal: false,
    models: [
      { id: "openai/gpt-4.1", name: "OpenAI GPT-4.1", contextLength: 1000000, capabilities: ["chat", "vision", "tools"] },
      { id: "anthropic/claude-sonnet-4", name: "Claude Sonnet 4", contextLength: 200000, capabilities: ["chat", "vision", "tools"] },
      { id: "deepseek/deepseek-r1", name: "DeepSeek R1", contextLength: 128000, capabilities: ["chat", "reasoning"] },
    ],
  },
  {
    id: "siliconflow",
    name: "SiliconFlow (硅基流动)",
    type: "openai-compatible",
    baseUrl: "https://api.siliconflow.cn/v1",
    apiKey: "",
    enabled: false,
    isLocal: false,
    models: [
      { id: "deepseek-ai/DeepSeek-V3", name: "DeepSeek-V3", contextLength: 128000, capabilities: ["chat", "tools"] },
      { id: "deepseek-ai/DeepSeek-R1", name: "DeepSeek-R1", contextLength: 128000, capabilities: ["chat", "reasoning"] },
      { id: "Qwen/Qwen2.5-72B-Instruct", name: "Qwen2.5 72B", contextLength: 128000, capabilities: ["chat", "tools"] },
    ],
  },
  {
    id: "dashscope",
    name: "阿里百炼 (DashScope)",
    type: "openai-compatible",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    apiKey: "",
    enabled: false,
    isLocal: false,
    models: [
      { id: "qwen-max", name: "Qwen Max", contextLength: 128000, capabilities: ["chat", "tools"] },
      { id: "qwen-plus", name: "Qwen Plus", contextLength: 128000, capabilities: ["chat", "tools"] },
      { id: "qwen-vl-max", name: "Qwen VL Max", contextLength: 128000, capabilities: ["chat", "vision"] },
    ],
  },
  {
    id: "moonshot",
    name: "Moonshot (Kimi)",
    type: "openai-compatible",
    baseUrl: "https://api.moonshot.cn/v1",
    apiKey: "",
    enabled: false,
    isLocal: false,
    models: [
      { id: "moonshot-v1-128k", name: "Moonshot 128K", contextLength: 128000, capabilities: ["chat", "tools"] },
      { id: "moonshot-v1-32k", name: "Moonshot 32K", contextLength: 32768, capabilities: ["chat", "tools"] },
    ],
  },
  {
    id: "ollama",
    name: "Ollama (本地 API)",
    type: "ollama",
    baseUrl: "http://localhost:11434",
    enabled: false,
    isLocal: true,
    models: [
      { id: "qwen2.5:7b", name: "Qwen 2.5 7B", contextLength: 32768, capabilities: ["chat", "tools"] },
      { id: "deepseek-r1:7b", name: "DeepSeek R1 7B", contextLength: 65536, capabilities: ["chat", "reasoning"] },
      { id: "llama3.2:latest", name: "Llama 3.2", contextLength: 128000, capabilities: ["chat"] },
    ],
  },
  {
    id: "lmstudio",
    name: "LM Studio (本地 API)",
    type: "lmstudio",
    baseUrl: "http://127.0.0.1:1234/v1",
    enabled: false,
    isLocal: true,
    models: [
      { id: "local-model", name: "默认已加载模型", contextLength: 32768, capabilities: ["chat"] },
    ],
  },
];

const BUILTIN_PROVIDER_IDS = new Set(defaultProviders.map((p) => p.id));

const initialState: ModelStoreState = {
  providers: defaultProviders,
  defaultProviderId: "openai",
  defaultModelId: "gpt-4.1",
  recentModels: [],
};

function migrateModelStoreState(raw: unknown): ModelStoreState {
  if (!raw || typeof raw !== "object") return initialState;
  const parsed = raw as Partial<ModelStoreState>;
  const existing = Array.isArray(parsed.providers) ? parsed.providers : [];

  const cleaned = existing
    .filter((p) => p && (p.type as string) !== "local-gguf" && p.id !== "local-gguf")
    .map((p) =>
      p.id === "deepseek" && p.type === "openai-compatible"
        ? { ...p, type: "deepseek" as ProviderType }
        : p
    );

  const existingIds = new Set(cleaned.map((p) => p.id));
  const merged = [...cleaned];
  for (const def of defaultProviders) {
    if (!existingIds.has(def.id)) merged.push(def);
  }

  const defaultProviderId =
    parsed.defaultProviderId && merged.some((p) => p.id === parsed.defaultProviderId)
      ? parsed.defaultProviderId
      : initialState.defaultProviderId;

  return {
    providers: merged,
    defaultProviderId,
    defaultModelId: parsed.defaultModelId || initialState.defaultModelId,
    recentModels: Array.isArray(parsed.recentModels)
      ? parsed.recentModels.filter((m) => !m.startsWith("local-gguf:"))
      : [],
  };
}

const [state, setState] = makePersisted(
  createStore<ModelStoreState>(initialState),
  {
    name: "seeker_model_store",
    serialize: (value) => JSON.stringify(value),
    deserialize: (value) => {
      try {
        return migrateModelStoreState(JSON.parse(value));
      } catch {
        return initialState;
      }
    },
  }
);

export function updateProvider(
  providerId: string,
  updates: Partial<Pick<ProviderConfig, "name" | "enabled" | "apiKey" | "baseUrl" | "customModels" | "models">>
): void {
  setState((s) => {
    const p = s.providers.find((item) => item.id === providerId);
    if (p) Object.assign(p, updates);
  });
}

export function setProviderModels(providerId: string, models: ModelInfo[]): void {
  setState((s) => {
    const p = s.providers.find((item) => item.id === providerId);
    if (p) p.models = models;
  });
}

export function addCustomModel(providerId: string, modelId: string): void {
  const trimmed = modelId.trim();
  if (!trimmed) return;
  setState((s) => {
    const p = s.providers.find((item) => item.id === providerId);
    if (!p) return;
    if (!p.customModels) p.customModels = [];
    if (!p.customModels.includes(trimmed)) p.customModels.push(trimmed);
  });
}

export function removeCustomModel(providerId: string, modelId: string): void {
  setState((s) => {
    const p = s.providers.find((item) => item.id === providerId);
    if (p && p.customModels) {
      p.customModels = p.customModels.filter((m) => m !== modelId);
    }
  });
}

export function setDefaultModel(providerId: string, modelId: string): void {
  setState((s) => {
    s.defaultProviderId = providerId;
    s.defaultModelId = modelId;
  });
}

export function recordRecentModel(providerId: string, modelId: string): void {
  const fullId = `${providerId}:${modelId}`;
  setState((s) => {
    const filtered = s.recentModels.filter((m) => m !== fullId);
    s.recentModels = [fullId, ...filtered].slice(0, 10);
  });
}

export function addProvider(provider: ProviderConfig): void {
  setState((s) => {
    s.providers.push(provider);
  });
}

export function removeProvider(providerId: string): void {
  if (BUILTIN_PROVIDER_IDS.has(providerId)) return;
  setState((s) => {
    s.providers = s.providers.filter((p) => p.id !== providerId);
  });
}

export function updateOllamaModels(models: ModelInfo[]): void {
  setProviderModels("ollama", models);
}

export function resetToDefaults(): void {
  setState(() => ({
    ...initialState,
    providers: defaultProviders.map((p) => ({ ...p, models: [...p.models] })),
    recentModels: [],
  }));
}

export function getEnabledProviders(): ProviderConfig[] {
  return state.providers.filter((p) => p.enabled);
}

export function getProvider(providerId: string): ProviderConfig | undefined {
  return state.providers.find((p) => p.id === providerId);
}

export function getModelInfo(providerId: string, modelId: string): ModelInfo | undefined {
  const provider = getProvider(providerId);
  if (!provider) return undefined;
  return provider.models.find((m) => m.id === modelId);
}

export function getDefaultFullModelId(): string {
  return `${state.defaultProviderId}:${state.defaultModelId}`;
}

export function parseFullModelId(fullId: string): { providerId: string; modelId: string } | null {
  const parts = fullId.split(":");
  if (parts.length < 2) return null;
  return {
    providerId: parts[0],
    modelId: parts.slice(1).join(":"),
  };
}

export function getAllAvailableModels(): Array<{
  providerId: string;
  providerName: string;
  model: ModelInfo;
  fullId: string;
}> {
  const result: Array<{
    providerId: string;
    providerName: string;
    model: ModelInfo;
    fullId: string;
  }> = [];

  for (const provider of getEnabledProviders()) {
    for (const model of provider.models) {
      result.push({
        providerId: provider.id,
        providerName: provider.name,
        model,
        fullId: `${provider.id}:${model.id}`,
      });
    }
    for (const customModelId of provider.customModels || []) {
      result.push({
        providerId: provider.id,
        providerName: provider.name,
        model: { id: customModelId, name: customModelId },
        fullId: `${provider.id}:${customModelId}`,
      });
    }
  }

  return result;
}

export function getLocalModels(): ModelInfo[] {
  const localProviders = state.providers.filter((p) => p.isLocal && p.enabled);
  return localProviders.flatMap((p) => p.models);
}

export const modelStore = {
  get state() {
    return state;
  },
  getEnabledProviders,
  getProvider,
  getModelInfo,
  getDefaultFullModelId,
  parseFullModelId,
  getAllAvailableModels,
  getLocalModels,
  updateProvider,
  setProviderModels,
  addCustomModel,
  removeCustomModel,
  setDefaultModel,
  recordRecentModel,
  addProvider,
  removeProvider,
  updateOllamaModels,
  resetToDefaults,
};

export default modelStore;
