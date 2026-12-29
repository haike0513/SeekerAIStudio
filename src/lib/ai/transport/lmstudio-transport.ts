import {
  streamText,
  convertToModelMessages,
  toUIMessageStream,
  type ChatTransport,
  type UIMessage,
  type UIMessageChunk,
  type ChatRequestOptions,
} from "ai";
import { getLanguageModel } from "../provider-factory";
import { normalizeModelId } from "../utils";
import { modelStore } from "@/lib/store";

/**
 * 通用 API ChatTransport（基于 AI SDK v7 + modelStore 动态提供商）
 * 支持 providerId:modelId 格式，例如: 'openai:gpt-4.1', 'deepseek:deepseek-chat', 'ollama:qwen2.5:7b'
 */
export class ApiChatTransport<UI_MESSAGE extends UIMessage>
  implements ChatTransport<UI_MESSAGE>
{
  private modelId: string;

  constructor(modelId?: string) {
    this.modelId = modelId || modelStore.getDefaultFullModelId();
  }

  setModel(modelId: string) {
    this.modelId = modelId;
  }

  async sendMessages(
    options: {
      trigger: "submit-message" | "regenerate-message";
      chatId: string;
      messageId: string | undefined;
      messages: UI_MESSAGE[];
      abortSignal: AbortSignal | undefined;
    } & ChatRequestOptions
  ): Promise<ReadableStream<UIMessageChunk>> {
    const modelMessages = await convertToModelMessages(
      options.messages.map(({ id: _id, ...rest }) => rest)
    );

    const fullModelId = normalizeModelId(
      this.modelId,
      modelStore.state.defaultProviderId || "openai"
    );
    const model = getLanguageModel(fullModelId);
    if (!model) {
      throw new Error(`无法加载模型 "${fullModelId}"，请在模型管理页面检查 API 配置`);
    }

    const result = streamText({
      model,
      messages: modelMessages,
      maxRetries: 1,
      abortSignal: options.abortSignal,
    });

    return toUIMessageStream({
      stream: result.stream,
    }) as ReadableStream<UIMessageChunk>;
  }

  async reconnectToStream(_options: {
    chatId: string;
  }): Promise<ReadableStream<UIMessageChunk> | null> {
    return null;
  }
}

/** 保持向后兼容的别名 */
export const LMStudioChatTransport = ApiChatTransport;
