mod commands;

use commands::api::ServerHandle;
use commands::logging::LogHandle;
use std::sync::{Arc, Mutex};
use tracing::info;
use tracing_subscriber::{fmt, layer::SubscriberExt, reload, util::SubscriberInitExt, EnvFilter};

/// 初始化日志系统，返回 reload handle 以便动态更改日志级别
/// 使用轻量级配置以加快启动速度
fn init_logger() -> Option<LogHandle> {
    let filter = EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info"));

    let (filter, reload_handle) = reload::Layer::new(filter);

    tracing_subscriber::registry()
        .with(filter)
        .with(
            fmt::layer()
                .with_target(false)
                .with_thread_ids(false)
                .with_thread_names(false)
                .with_file(false)
                .with_line_number(false)
                .compact(),
        )
        .init();

    Some(reload_handle)
}

// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
#[tauri::command]
fn greet(name: &str) -> String {
    use tracing::{debug, info};
    info!("收到 greet 命令，name: {}", name);
    let result = format!("Hello, {}! You've been greeted from Rust!", name);
    debug!("greet 命令返回: {}", result);
    result
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // 初始化日志系统
    let log_reload_handle = init_logger();

    // 创建日志级别管理状态
    let log_handle_state = Arc::new(Mutex::new(log_reload_handle));

    // 创建服务器状态管理（默认关闭）
    let server_handle_state = Arc::new(Mutex::new(None::<ServerHandle>));

    info!("正在初始化 Tauri 3 应用...");
    tauri::Builder::default()
        .runtime(tauri_runtime_wry::Wry::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_http::init())
        .manage(log_handle_state)
        .manage(server_handle_state)
        .invoke_handler(tauri::generate_handler![
            greet,
            // 日志相关命令
            commands::logging::get_log_level,
            commands::logging::set_log_level,
            // 本地 API 服务器控制相关命令
            commands::api::get_server_status,
            commands::api::start_server,
            commands::api::stop_server,
            // 存储与系统相关命令
            commands::storage::get_app_paths,
            commands::storage::read_file,
            commands::storage::write_file,
            commands::storage::list_directory,
            commands::storage::create_directory,
            commands::storage::delete_file,
            commands::storage::file_exists,
            commands::storage::get_system_info,
            commands::storage::save_setting,
            commands::storage::get_setting,
            commands::storage::get_all_settings,
            // 外部 API 与工具库接口命令（通用 HTTP 代理、ComfyUI、健康检测）
            commands::tools::proxy_http_request,
            commands::tools::check_service_health,
            commands::tools::comfyui_system_stats,
            commands::speech::project_voices,
            commands::speech::speak_project_line,
            commands::media::generate_project_media,
            commands::media::shots::generate_project_shots,
            commands::media::pictures::generate_project_pictures,
            commands::tools::comfyui_object_info,
            commands::tools::comfyui_queue_prompt,
            commands::tools::comfyui_get_history,
            commands::tools::comfyui_get_queue,
            commands::tools::comfyui_interrupt,
            commands::tools::comfyui_fetch_image
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");

    info!("Tauri 应用程序已关闭");
}
