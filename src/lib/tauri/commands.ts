/**
 * Tauri 命令封装
 *
 * 提供类型安全的 Tauri 3 命令调用（存储、日志、本地网关、外部 API 代理与 ComfyUI 工具接口）
 */

import { invoke } from "@tauri-apps/api/core";
import type { MediaDraft } from "@/lib/media-jobs";

/** 枚举设备语音，不请求第三方服务。 */
export function projectVoices() {
  return invoke<import("@/lib/dubbing").SystemVoice[]>("project_voices");
}

/** 读取本地合成的 WAV 文件字节。 */
export function speakProjectLine(text: string, voice: string, rate: number) {
  return invoke<ArrayBuffer>("speak_project_line", { text, voice, rate });
}

/** 提交单个批量绘图工作流，按条目顺序返回输出节点。 */
export function generateProjectPictures(request: {
  baseUrl: string;
  dryRun: boolean;
  width: number;
  height: number;
  references: string[];
  items: Array<{prompt: string; seed: number; images: number[]}>;
}) {
  return invoke<{id: string | null; nodes: string[]}>("generate_project_pictures", {request});
}

type MediaInput = MediaDraft & {baseUrl:string; dryRun:boolean; firstPng?:string; lastPng?:string; referencePngs?:string[]};

/** 一次提交多个动态分镜，每个保存节点对应一个输入镜头。 */
export function generateProjectShots(requests: MediaInput[]) {
  return invoke<{id:string|null; nodes:string[]}>("generate_project_shots",{requests});
}

/** 预检时不入队，正式提交后返回 ComfyUI 任务 ID。 */
export function generateProjectMedia(request: MediaInput) {
  return invoke<string | null>("generate_project_media",{ request });
}

/** 判断当前是否运行在 Tauri 桌面环境中 */
export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

// ============ 类型定义 ============

/** 应用路径信息 */
export interface AppPaths {
  config: string;
  data: string;
  cache: string;
  logs: string;
  models: string;
}

/** 文件/目录条目 */
export interface FileEntry {
  name: string;
  path: string;
  is_directory: boolean;
  size: number;
  modified_at?: number;
}

/** 系统信息 */
export interface SystemInfo {
  os: string;
  arch: string;
  total_memory: number;
  available_memory: number;
  cpu_count: number;
}

/** 通用 HTTP 代理请求 */
export interface ProxyHttpRequest {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: unknown;
  timeout_ms?: number;
  response_as_base64?: boolean;
}

/** 通用 HTTP 代理响应 */
export interface ProxyHttpResponse {
  status: number;
  ok: boolean;
  headers: Record<string, string>;
  body: string;
  is_base64: boolean;
  elapsed_ms: number;
}

/** 服务连通性检测结果 */
export interface ServiceHealthResult {
  healthy: boolean;
  status: number | null;
  latency_ms: number;
  message: string;
  details: unknown;
}

/** ComfyUI 提交队列响应 */
export interface ComfyUIQueuePromptResponse {
  prompt_id: string;
  number?: number;
  node_errors?: Record<string, unknown>;
}

// ============ 存储命令 ============

/** 获取应用路径 */
export async function getAppPaths(): Promise<AppPaths> {
  return invoke<AppPaths>("get_app_paths");
}

/** 读取文件内容 */
export async function readFile(path: string): Promise<string> {
  return invoke<string>("read_file", { path });
}

/** 写入文件内容 */
export async function writeFile(path: string, content: string): Promise<void> {
  return invoke("write_file", { path, content });
}

/** 列出目录内容 */
export async function listDirectory(path: string): Promise<FileEntry[]> {
  return invoke<FileEntry[]>("list_directory", { path });
}

/** 创建目录 */
export async function createDirectory(path: string): Promise<void> {
  return invoke("create_directory", { path });
}

/** 删除文件或目录 */
export async function deleteFile(path: string, recursive: boolean = false): Promise<void> {
  return invoke("delete_file", { path, recursive });
}

/** 检查文件是否存在 */
export async function fileExists(path: string): Promise<boolean> {
  return invoke<boolean>("file_exists", { path });
}

/** 获取系统信息 */
export async function getSystemInfo(): Promise<SystemInfo> {
  return invoke<SystemInfo>("get_system_info");
}

/** 保存设置 */
export async function saveSetting(key: string, value: string): Promise<void> {
  return invoke("save_setting", { key, value });
}

/** 读取设置 */
export async function getSetting(key: string, defaultValue?: string): Promise<string | null> {
  return invoke<string | null>("get_setting", { key, defaultValue: defaultValue ?? null });
}

/** 获取所有设置 */
export async function getAllSettings(): Promise<Record<string, unknown>> {
  return invoke<Record<string, unknown>>("get_all_settings");
}

// ============ 服务器控制命令 ============

/** 服务器状态 */
export interface ServerStatus {
  is_running: boolean;
  address: string | null;
}

/** 获取服务器状态 */
export async function getServerStatus(): Promise<ServerStatus> {
  return invoke<ServerStatus>("get_server_status");
}

/** 启动服务器 */
export async function startServer(): Promise<ServerStatus> {
  return invoke<ServerStatus>("start_server");
}

/** 停止服务器 */
export async function stopServer(): Promise<ServerStatus> {
  return invoke<ServerStatus>("stop_server");
}

// ============ 日志命令 ============

/** 日志级别 */
export type LogLevel = "trace" | "debug" | "info" | "warn" | "error";

/** 获取当前日志级别 */
export async function getLogLevel(): Promise<string> {
  return invoke<string>("get_log_level");
}

/** 设置日志级别 */
export async function setLogLevel(level: LogLevel): Promise<void> {
  return invoke("set_log_level", { level });
}

// ============ 外部 API 与工具库命令 ============

/** 通过 Rust 端代理发起 HTTP 请求（避免 WebView CORS 限制） */
export async function proxyHttpRequest(request: ProxyHttpRequest): Promise<ProxyHttpResponse> {
  return invoke<ProxyHttpResponse>("proxy_http_request", { request });
}

/** 检测外部 API/工具服务健康状态 */
export async function checkServiceHealth(
  url: string,
  headers?: Record<string, string>,
  timeoutMs?: number
): Promise<ServiceHealthResult> {
  return invoke<ServiceHealthResult>("check_service_health", {
    url,
    headers: headers ?? null,
    timeoutMs: timeoutMs ?? null,
  });
}

/** 获取 ComfyUI 系统状态 */
export async function comfyuiSystemStats(baseUrl: string): Promise<Record<string, unknown>> {
  return invoke<Record<string, unknown>>("comfyui_system_stats", { baseUrl });
}

/** 获取 ComfyUI 节点/模型定义信息 */
export async function comfyuiObjectInfo(
  baseUrl: string,
  nodeClass?: string
): Promise<Record<string, unknown>> {
  return invoke<Record<string, unknown>>("comfyui_object_info", {
    baseUrl,
    nodeClass: nodeClass ?? null,
  });
}

/** 提交 ComfyUI 工作流 */
export async function comfyuiQueuePrompt(
  baseUrl: string,
  prompt: Record<string, unknown>,
  clientId?: string
): Promise<ComfyUIQueuePromptResponse> {
  return invoke<ComfyUIQueuePromptResponse>("comfyui_queue_prompt", {
    baseUrl,
    prompt,
    clientId: clientId ?? null,
  });
}

/** 获取 ComfyUI 任务历史 */
export async function comfyuiGetHistory(
  baseUrl: string,
  promptId?: string
): Promise<Record<string, unknown>> {
  return invoke<Record<string, unknown>>("comfyui_get_history", {
    baseUrl,
    promptId: promptId ?? null,
  });
}

/** 获取 ComfyUI 队列状态 */
export async function comfyuiGetQueue(baseUrl: string): Promise<Record<string, unknown>> {
  return invoke<Record<string, unknown>>("comfyui_get_queue", { baseUrl });
}

/** 中断 ComfyUI 当前任务 */
export async function comfyuiInterrupt(baseUrl: string): Promise<void> {
  return invoke("comfyui_interrupt", { baseUrl });
}

/** 获取 ComfyUI 输出图片（返回 data URL） */
export async function comfyuiFetchImage(
  baseUrl: string,
  filename: string,
  subfolder?: string,
  imageType?: string
): Promise<string> {
  return invoke<string>("comfyui_fetch_image", {
    baseUrl,
    filename,
    subfolder: subfolder ?? null,
    imageType: imageType ?? null,
  });
}
