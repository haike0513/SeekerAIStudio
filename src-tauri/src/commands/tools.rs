//! 外部 API 与工具库接口命令（通用 HTTP 代理、ComfyUI、服务连通性检测等）

use base64::Engine;
use reqwest::header::{HeaderMap, HeaderName, HeaderValue};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::time::{Duration, Instant};
use tracing::{debug, info, warn};

/// 构建共享 HTTP 客户端
fn build_http_client(timeout_ms: Option<u64>) -> Result<reqwest::Client, String> {
    let timeout = Duration::from_millis(timeout_ms.unwrap_or(60_000));
    reqwest::Client::builder()
        .timeout(timeout)
        .build()
        .map_err(|e| format!("创建 HTTP 客户端失败: {}", e))
}

/// 标准化服务基础 URL（去除末尾斜杠）
fn normalize_base_url(base_url: &str) -> Result<String, String> {
    let trimmed = base_url.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return Err("服务地址不能为空".to_string());
    }
    let parsed = url::Url::parse(trimmed).map_err(|e| format!("无效的服务地址: {}", e))?;
    match parsed.scheme() {
        "http" | "https" => Ok(trimmed.to_string()),
        scheme => Err(format!("不支持的协议类型: {}", scheme)),
    }
}

/// 通用 HTTP 代理请求参数
#[derive(Debug, Deserialize)]
pub struct ProxyHttpRequest {
    pub url: String,
    pub method: Option<String>,
    pub headers: Option<HashMap<String, String>>,
    pub body: Option<Value>,
    pub timeout_ms: Option<u64>,
    /// 是否以 base64 返回响应体（适合图片/音频等二进制数据）
    pub response_as_base64: Option<bool>,
}

/// 通用 HTTP 代理响应
#[derive(Debug, Serialize)]
pub struct ProxyHttpResponse {
    pub status: u16,
    pub ok: bool,
    pub headers: HashMap<String, String>,
    pub body: String,
    pub is_base64: bool,
    pub elapsed_ms: u64,
}

/// 通过 Rust 端代理发起 HTTP 请求，避免 WebView CORS 限制
#[tauri::command]
pub async fn proxy_http_request(request: ProxyHttpRequest) -> Result<ProxyHttpResponse, String> {
    let parsed_url =
        url::Url::parse(request.url.trim()).map_err(|e| format!("无效的请求 URL: {}", e))?;
    match parsed_url.scheme() {
        "http" | "https" => {}
        scheme => return Err(format!("不支持的协议: {}", scheme)),
    }

    let method_str = request
        .method
        .unwrap_or_else(|| "GET".to_string())
        .to_uppercase();
    let method = reqwest::Method::from_bytes(method_str.as_bytes())
        .map_err(|e| format!("无效的 HTTP 方法: {}", e))?;

    debug!("代理 HTTP 请求: {} {}", method, parsed_url);
    let client = build_http_client(request.timeout_ms)?;

    let mut header_map = HeaderMap::new();
    if let Some(headers) = request.headers {
        for (k, v) in headers {
            let name = HeaderName::from_bytes(k.as_bytes())
                .map_err(|e| format!("无效的请求头名 {}: {}", k, e))?;
            let value = HeaderValue::from_str(&v)
                .map_err(|e| format!("无效的请求头值 {}: {}", k, e))?;
            header_map.insert(name, value);
        }
    }

    let mut req_builder = client.request(method, parsed_url).headers(header_map);
    if let Some(body) = request.body {
        if let Some(s) = body.as_str() {
            req_builder = req_builder.body(s.to_string());
        } else {
            req_builder = req_builder.json(&body);
        }
    }

    let started = Instant::now();
    let resp = req_builder
        .send()
        .await
        .map_err(|e| format!("HTTP 请求失败: {}", e))?;
    let elapsed_ms = started.elapsed().as_millis() as u64;

    let status = resp.status().as_u16();
    let ok = resp.status().is_success();
    let mut resp_headers = HashMap::new();
    for (k, v) in resp.headers() {
        if let Ok(val) = v.to_str() {
            resp_headers.insert(k.as_str().to_string(), val.to_string());
        }
    }

    let as_base64 = request.response_as_base64.unwrap_or(false);
    let body = if as_base64 {
        let bytes = resp
            .bytes()
            .await
            .map_err(|e| format!("读取二进制响应失败: {}", e))?;
        base64::engine::general_purpose::STANDARD.encode(bytes)
    } else {
        resp.text()
            .await
            .map_err(|e| format!("读取文本响应失败: {}", e))?
    };

    Ok(ProxyHttpResponse {
        status,
        ok,
        headers: resp_headers,
        body,
        is_base64: as_base64,
        elapsed_ms,
    })
}

/// 服务连通性检测结果
#[derive(Debug, Serialize)]
pub struct ServiceHealthResult {
    pub healthy: bool,
    pub status: Option<u16>,
    pub latency_ms: u64,
    pub message: String,
    pub details: Option<Value>,
}

/// 检测外部服务健康状态（适用于 Ollama、LM Studio、ComfyUI、SD WebUI、OpenAI 兼容网关等）
#[tauri::command]
pub async fn check_service_health(
    url: String,
    headers: Option<HashMap<String, String>>,
    timeout_ms: Option<u64>,
) -> Result<ServiceHealthResult, String> {
    let parsed_url = url::Url::parse(url.trim()).map_err(|e| format!("无效的检测地址: {}", e))?;
    let client = build_http_client(Some(timeout_ms.unwrap_or(5_000)))?;

    let mut header_map = HeaderMap::new();
    if let Some(hdrs) = headers {
        for (k, v) in hdrs {
            if let (Ok(name), Ok(val)) = (
                HeaderName::from_bytes(k.as_bytes()),
                HeaderValue::from_str(&v),
            ) {
                header_map.insert(name, val);
            }
        }
    }

    let started = Instant::now();
    match client.get(parsed_url).headers(header_map).send().await {
        Ok(resp) => {
            let latency_ms = started.elapsed().as_millis() as u64;
            let status = resp.status().as_u16();
            let healthy = resp.status().is_success();
            let text = resp.text().await.unwrap_or_default();
            let details = serde_json::from_str::<Value>(&text).ok();
            Ok(ServiceHealthResult {
                healthy,
                status: Some(status),
                latency_ms,
                message: if healthy {
                    "服务连接正常".to_string()
                } else {
                    format!("服务返回异常状态码: HTTP {}", status)
                },
                details,
            })
        }
        Err(e) => {
            let latency_ms = started.elapsed().as_millis() as u64;
            warn!("服务健康检测失败 ({}): {}", url, e);
            Ok(ServiceHealthResult {
                healthy: false,
                status: None,
                latency_ms,
                message: format!("无法连接到服务: {}", e),
                details: None,
            })
        }
    }
}

/// ComfyUI 提交工作流响应
#[derive(Debug, Serialize, Deserialize)]
pub struct ComfyUIQueuePromptResponse {
    pub prompt_id: String,
    pub number: Option<u64>,
    pub node_errors: Option<Value>,
}

/// 检查 ComfyUI 服务状态并获取系统统计信息
#[tauri::command]
pub async fn comfyui_system_stats(base_url: String) -> Result<Value, String> {
    let base = normalize_base_url(&base_url)?;
    let client = build_http_client(Some(8_000))?;
    let resp = client
        .get(format!("{}/system_stats", base))
        .send()
        .await
        .map_err(|e| format!("连接 ComfyUI 失败: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("ComfyUI 返回错误状态: HTTP {}", resp.status()));
    }

    resp.json::<Value>()
        .await
        .map_err(|e| format!("解析 ComfyUI 系统信息失败: {}", e))
}

/// 获取 ComfyUI 节点/模型定义信息（可传指定节点名如 CheckpointLoaderSimple）
#[tauri::command]
pub async fn comfyui_object_info(
    base_url: String,
    node_class: Option<String>,
) -> Result<Value, String> {
    let base = normalize_base_url(&base_url)?;
    let client = build_http_client(Some(15_000))?;
    let endpoint = match node_class {
        Some(name) if !name.trim().is_empty() => format!("{}/object_info/{}", base, name.trim()),
        _ => format!("{}/object_info", base),
    };

    let resp = client
        .get(endpoint)
        .send()
        .await
        .map_err(|e| format!("获取 ComfyUI 节点信息失败: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("ComfyUI 返回错误状态: HTTP {}", resp.status()));
    }

    resp.json::<Value>()
        .await
        .map_err(|e| format!("解析 ComfyUI 节点信息失败: {}", e))
}

/// 提交 ComfyUI API 格式工作流到执行队列
#[tauri::command]
pub async fn comfyui_queue_prompt(
    base_url: String,
    prompt: Value,
    client_id: Option<String>,
) -> Result<ComfyUIQueuePromptResponse, String> {
    let base = normalize_base_url(&base_url)?;
    let client = build_http_client(Some(30_000))?;

    let mut payload = serde_json::json!({
        "prompt": prompt
    });
    if let Some(cid) = client_id {
        payload["client_id"] = Value::String(cid);
    }

    info!("向 ComfyUI ({}) 提交工作流任务", base);
    let resp = client
        .post(format!("{}/prompt", base))
        .json(&payload)
        .send()
        .await
        .map_err(|e| format!("提交 ComfyUI 任务失败: {}", e))?;

    let status = resp.status();
    let text = resp
        .text()
        .await
        .map_err(|e| format!("读取 ComfyUI 响应失败: {}", e))?;

    if !status.is_success() {
        return Err(format!("ComfyUI 拒绝了工作流 (HTTP {}): {}", status, text));
    }

    serde_json::from_str::<ComfyUIQueuePromptResponse>(&text)
        .map_err(|e| format!("解析 ComfyUI 队列响应失败: {}", e))
}

/// 获取 ComfyUI 任务历史记录
#[tauri::command]
pub async fn comfyui_get_history(
    base_url: String,
    prompt_id: Option<String>,
) -> Result<Value, String> {
    let base = normalize_base_url(&base_url)?;
    let client = build_http_client(Some(15_000))?;
    let endpoint = match prompt_id {
        Some(id) if !id.trim().is_empty() => format!("{}/history/{}", base, id.trim()),
        _ => format!("{}/history", base),
    };

    let resp = client
        .get(endpoint)
        .send()
        .await
        .map_err(|e| format!("获取 ComfyUI 历史失败: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("ComfyUI 返回错误状态: HTTP {}", resp.status()));
    }

    resp.json::<Value>()
        .await
        .map_err(|e| format!("解析 ComfyUI 历史失败: {}", e))
}

/// 获取 ComfyUI 当前队列状态
#[tauri::command]
pub async fn comfyui_get_queue(base_url: String) -> Result<Value, String> {
    let base = normalize_base_url(&base_url)?;
    let client = build_http_client(Some(10_000))?;
    let resp = client
        .get(format!("{}/queue", base))
        .send()
        .await
        .map_err(|e| format!("获取 ComfyUI 队列失败: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("ComfyUI 返回错误状态: HTTP {}", resp.status()));
    }

    resp.json::<Value>()
        .await
        .map_err(|e| format!("解析 ComfyUI 队列失败: {}", e))
}

/// 中断 ComfyUI 当前正在执行的任务
#[tauri::command]
pub async fn comfyui_interrupt(base_url: String) -> Result<(), String> {
    let base = normalize_base_url(&base_url)?;
    let client = build_http_client(Some(10_000))?;
    let resp = client
        .post(format!("{}/interrupt", base))
        .send()
        .await
        .map_err(|e| format!("中断 ComfyUI 任务失败: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("中断失败: HTTP {}", resp.status()));
    }
    Ok(())
}

/// 从 ComfyUI 获取生成的图片并返回 Data URL
#[tauri::command]
pub async fn comfyui_fetch_image(
    base_url: String,
    filename: String,
    subfolder: Option<String>,
    image_type: Option<String>,
) -> Result<String, String> {
    let base = normalize_base_url(&base_url)?;
    let client = build_http_client(Some(30_000))?;

    let mut target =
        url::Url::parse(&format!("{}/view", base)).map_err(|e| format!("构建 URL 失败: {}", e))?;
    {
        let mut pairs = target.query_pairs_mut();
        pairs.append_pair("filename", &filename);
        if let Some(sub) = subfolder {
            if !sub.is_empty() {
                pairs.append_pair("subfolder", &sub);
            }
        }
        pairs.append_pair("type", image_type.as_deref().unwrap_or("output"));
    }

    let resp = client
        .get(target)
        .send()
        .await
        .map_err(|e| format!("获取 ComfyUI 图片失败: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("获取图片失败: HTTP {}", resp.status()));
    }

    let content_type = resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("image/png")
        .to_string();

    let bytes = resp
        .bytes()
        .await
        .map_err(|e| format!("读取图片字节失败: {}", e))?;

    let encoded = base64::engine::general_purpose::STANDARD.encode(bytes);
    Ok(format!("data:{};base64,{}", content_type, encoded))
}
