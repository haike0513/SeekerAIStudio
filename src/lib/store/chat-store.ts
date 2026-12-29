/**
 * Chat Store - 聊天状态管理
 * 
 * 负责管理聊天会话和消息的持久化存储
 */

import { createStore } from "solid-js";
import { makePersisted } from "@solid-primitives/storage";
import { nanoid } from "nanoid";

// ============ 类型定义 ============

export interface ChatMessage {
    id: string;
    sessionId: string;
    role: "user" | "assistant" | "system";
    content: string;
    createdAt: number;
    tokens?: number;
    status?: "pending" | "streaming" | "complete" | "error";
    metadata?: {
        model?: string;
        provider?: string;
        finishReason?: string;
    };
}

export interface ChatSession {
    id: string;
    title: string;
    modelId: string;
    systemPrompt?: string;
    createdAt: number;
    updatedAt: number;
    messageCount: number;
    lastMessage?: string;
}

export interface ChatState {
    sessions: ChatSession[];
    messages: Record<string, ChatMessage[]>; // sessionId -> messages
    activeSessionId: string | null;
    isLoading: boolean;
}

// ============ 初始状态 ============

const initialState: ChatState = {
    sessions: [],
    messages: {},
    activeSessionId: null,
    isLoading: false,
};

// ============ Store 创建 ============

const [state, setState] = makePersisted(
    createStore<ChatState>(initialState),
    {
        name: "seeker_chat_store",
        // 自定义序列化以处理嵌套对象
        serialize: (value) => JSON.stringify(value),
        deserialize: (value) => JSON.parse(value),
    }
);

// ============ Actions ============

/**
 * 创建新会话
 */
export function createSession(options?: {
    title?: string;
    modelId?: string;
    systemPrompt?: string;
}): string {
    const id = nanoid();
    const now = Date.now();

    const session: ChatSession = {
        id,
        title: options?.title || "新对话",
        modelId: options?.modelId || "openai:gpt-4o",
        systemPrompt: options?.systemPrompt,
        createdAt: now,
        updatedAt: now,
        messageCount: 0,
    };

    setState(draft => {
        draft.sessions.unshift(session);
        draft.messages[id] = [];
        draft.activeSessionId = id;
    });

    return id;
}

/**
 * 删除会话
 */
export function deleteSession(sessionId: string): void {
    setState(draft => {
        draft.sessions = draft.sessions.filter(s => s.id !== sessionId);
        delete draft.messages[sessionId];
        if (draft.activeSessionId === sessionId) draft.activeSessionId = draft.sessions[0]?.id ?? null;
    });
}

/**
 * 更新会话
 */
export function updateSession(
    sessionId: string,
    updates: Partial<Pick<ChatSession, "title" | "modelId" | "systemPrompt">>
): void {
    setState(draft => {
        const session = draft.sessions.find(s => s.id === sessionId);
        if (session) Object.assign(session, updates, { updatedAt: Date.now() });
    });
}

/**
 * 设置当前活动会话
 */
export function setActiveSession(sessionId: string | null): void {
    setState(draft => { draft.activeSessionId = sessionId; });
}

// 消息和列表摘要在同一次持久化更新中写入。
function editMessages(sessionId: string, change: (messages: ChatMessage[]) => void) {
    setState(draft => {
        const session = draft.sessions.find(s => s.id === sessionId);
        if (!session) return;
        const messages = draft.messages[sessionId] ??= [];
        change(messages);
        session.messageCount = messages.length;
        session.lastMessage = messages[messages.length - 1]?.content.slice(0, 100);
        session.updatedAt = Date.now();
    });
}

/**
 * 添加消息
 */
export function addMessage(
    sessionId: string,
    message: Omit<ChatMessage, "id" | "sessionId" | "createdAt">
): string {
    const id = nanoid();
    const now = Date.now();

    const newMessage: ChatMessage = {
        ...message,
        id,
        sessionId,
        createdAt: now,
        status: message.status || "complete",
    };

    editMessages(sessionId, messages => { messages.push(newMessage); });

    return id;
}

/**
 * 更新消息
 */
export function updateMessage(
    sessionId: string,
    messageId: string,
    updates: Partial<Pick<ChatMessage, "content" | "status" | "tokens" | "metadata">>
): void {
    editMessages(sessionId, messages => {
        const message = messages.find(m => m.id === messageId);
        if (message) Object.assign(message, updates);
    });
}

/**
 * 删除消息
 */
export function deleteMessage(sessionId: string, messageId: string): void {
    editMessages(sessionId, messages => {
        const index = messages.findIndex(m => m.id === messageId);
        if (index >= 0) messages.splice(index, 1);
    });
}

/**
 * 清空会话消息
 */
export function clearSessionMessages(sessionId: string): void {
    editMessages(sessionId, messages => { messages.length = 0; });
}

/**
 * 获取会话的消息
 */
export function getSessionMessages(sessionId: string): ChatMessage[] {
    return state.messages[sessionId] || [];
}

/**
 * 获取会话
 */
export function getSession(sessionId: string): ChatSession | undefined {
    return state.sessions.find((s) => s.id === sessionId);
}

/**
 * 自动生成会话标题
 */
export function autoGenerateTitle(sessionId: string): void {
    const messages = state.messages[sessionId];
    if (!messages || messages.length === 0) return;

    // 使用第一条用户消息作为标题
    const firstUserMessage = messages.find((m) => m.role === "user");
    if (firstUserMessage) {
        const title = firstUserMessage.content.slice(0, 50) +
            (firstUserMessage.content.length > 50 ? "..." : "");
        updateSession(sessionId, { title });
    }
}

/**
 * 设置加载状态
 */
export function setLoading(loading: boolean): void {
    setState(draft => { draft.isLoading = loading; });
}

// ============ Selectors ============

/**
 * 获取排序后的会话列表 (按更新时间倒序)
 */
export function getSortedSessions(): ChatSession[] {
    return [...state.sessions].sort((a, b) => b.updatedAt - a.updatedAt);
}

/**
 * 获取当前活动会话
 */
export function getActiveSession(): ChatSession | undefined {
    if (!state.activeSessionId) return undefined;
    return state.sessions.find((s) => s.id === state.activeSessionId);
}

/**
 * 获取当前活动会话的消息
 */
export function getActiveSessionMessages(): ChatMessage[] {
    if (!state.activeSessionId) return [];
    return state.messages[state.activeSessionId] || [];
}

// ============ 导出 ============

export const chatStore = {
    // State (只读)
    get state() {
        return state;
    },

    // Getters
    getSortedSessions,
    getActiveSession,
    getActiveSessionMessages,
    getSession,
    getSessionMessages,

    // Actions
    createSession,
    deleteSession,
    updateSession,
    setActiveSession,
    addMessage,
    updateMessage,
    deleteMessage,
    clearSessionMessages,
    autoGenerateTitle,
    setLoading,
};

export default chatStore;
