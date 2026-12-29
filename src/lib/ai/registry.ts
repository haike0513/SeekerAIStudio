/**
 * AI Provider Registry
 *
 * 动态桥接 modelStore 与 provider-factory，支持 providerId:modelId 访问语言模型与图像模型
 */

import { createOpenAI } from "@ai-sdk/openai";
import { createGoogle } from "@ai-sdk/google";
import { getLanguageModel } from "./provider-factory";
import { getProvider, parseFullModelId } from "@/lib/store";

export const registry = {
  /** 根据 providerId:modelId 获取语言模型实例 */
  languageModel(fullModelId: string) {
    const model = getLanguageModel(fullModelId);
    if (!model) {
      throw new Error(`无法创建语言模型 "${fullModelId}"，请检查对应提供商是否已启用并配置 API Key`);
    }
    return model;
  },

  /** 根据 providerId:modelId 获取图像生成模型实例（支持 OpenAI / Google） */
  imageModel(fullModelId: string) {
    const parsed = parseFullModelId(fullModelId);
    if (!parsed) {
      throw new Error(`无效的图像模型 ID: ${fullModelId}`);
    }
    const config = getProvider(parsed.providerId);
    if (!config) {
      throw new Error(`未找到图像模型提供商: ${parsed.providerId}`);
    }

    if (config.type === "openai") {
      const openai = createOpenAI({
        apiKey: config.apiKey || "",
        baseURL: config.baseUrl || undefined,
      });
      return openai.image(parsed.modelId);
    }

    if (config.type === "google") {
      const google = createGoogle({
        apiKey: config.apiKey || "",
        baseURL: config.baseUrl || undefined,
      });
      return google.image(parsed.modelId);
    }

    throw new Error(`提供商 "${parsed.providerId}" 暂不支持 AI SDK 图像生成，请改用 OpenAI / Google 或 ComfyUI`);
  },
};
