/**
 * Store 统一导出
 *
 * 集中导出所有状态管理模块
 */

// Chat Store
export {
  chatStore,
  type ChatSession,
  type ChatMessage,
  type ChatState,
  createSession,
  deleteSession,
  updateSession,
  setActiveSession,
  addMessage,
  updateMessage,
  deleteMessage,
  clearSessionMessages,
  getSessionMessages,
  getSession,
  getSortedSessions,
  getActiveSession,
  getActiveSessionMessages,
  autoGenerateTitle,
  setLoading,
} from "./chat-store";

// Model Store
export {
  modelStore,
  defaultProviders,
  type ProviderType,
  type ModelInfo,
  type ProviderConfig,
  type ModelStoreState,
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
  getEnabledProviders,
  getProvider,
  getModelInfo,
  getDefaultFullModelId,
  parseFullModelId,
  getAllAvailableModels,
  getLocalModels,
} from "./model-store";

// AI Config (Legacy - 保持兼容)
export {
  aiConfig,
  setAiConfig,
  getActiveProvider,
  type AIProviderConfig,
  type AIConfigState,
} from "./ai-config";
