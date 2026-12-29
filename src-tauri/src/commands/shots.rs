//! 用结构化操作组合图生视频配方。共享加载器，每个镜头保留单独的保存节点。
use super::{Kind, MediaRequest, Workspace};
use anyhow::{ensure, Context, Result};
use serde::Serialize;
use serde_json::{json, Value};
use std::{collections::HashSet, fs};
use tauri::Manager;

#[derive(Serialize)]
pub struct ShotTicket {
    id: Option<String>,
    nodes: Vec<String>,
}

fn validate(requests: &[MediaRequest]) -> Result<String> {
    ensure!((1..=8).contains(&requests.len()), "请选择 1 到 8 个镜头");
    let endpoint = requests[0].endpoint()?;
    for request in requests {
        ensure!(
            matches!(request.kind, Kind::Video)
                && (request.first_png.is_some() || !request.reference_pngs.is_empty())
                && request.template() == requests[0].template()
                && request.dry_run == requests[0].dry_run
                && request.endpoint()? == endpoint,
            "镜头来源或任务参数无效"
        );
    }
    Ok(endpoint)
}

// 只给分支的操作别名和参数添加前缀，不改写用户输入或编译后的节点。
pub(super) fn append_branch(ops: &mut Vec<Value>, recipe: &Value, index: usize) -> Result<()> {
    let shared = ["unet", "clip", "vae", "sound"];
    for src in recipe["ops"].as_array().context("视频配方无效")? {
        let mut op = src.clone();
        let owner = src["as"]
            .as_str()
            .or_else(|| src["node"].as_str())
            .unwrap_or_default();
        if index > 0 && shared.contains(&owner) {
            continue;
        }
        for key in ["as", "node", "from", "to"] {
            if let Some(address) = src[key].as_str() {
                let alias = address.split('.').next().unwrap_or_default();
                if !shared.contains(&alias) {
                    op[key] = json!(format!("shot{index}_{address}"));
                }
            }
        }
        if src["op"] == "set_widget" {
            if let Some(param) = src["value"]
                .as_str()
                .and_then(|s| s.strip_prefix("${"))
                .and_then(|s| s.strip_suffix('}'))
            {
                let default = &recipe["params"][param]["default"];
                ensure!(!default.is_null(), "缺少配方参数 {param}");
                op["value"] = default.clone();
            }
        }
        ops.push(op);
    }
    Ok(())
}

pub(super) async fn compile(
    workspace: &Workspace,
    requests: &[MediaRequest],
) -> Result<(Value, Vec<String>)> {
    workspace
        .cli(&["project", "init", "--where", "local"])
        .await?;
    workspace.template(requests[0].template()).await?;
    let fragment: Value =
        serde_json::from_slice(&fs::read(workspace.dir.join("fragments/source.json"))?)?;
    let mut ops = Vec::new();
    let mut uploaded = std::collections::HashMap::new();
    for (i, r) in requests.iter().enumerate() {
        let recipe = workspace
            .video_recipe(r, &fragment["_fragment"]["params"], &mut uploaded)
            .await?;
        append_branch(&mut ops, &recipe, i)?;
    }
    let aliases = workspace.apply_video(&Value::Array(ops)).await?;
    let prompt = workspace.preflight().await?;
    let mut nodes = Vec::new();
    for i in 0..requests.len() {
        let id = aliases[format!("shot{i}_save")]
            .as_u64()
            .context("未找到镜头保存节点")?
            .to_string();
        ensure!(
            prompt[&id]["class_type"] == "SaveVideo",
            "镜头输出类型不正确"
        );
        nodes.push(id);
    }
    ensure!(
        nodes.iter().collect::<HashSet<_>>().len() == nodes.len(),
        "保存节点重复"
    );
    Ok((prompt, nodes))
}

/// 预检或提交一个本机多镜头工作流，返回与请求顺序相同的保存节点列表。
#[tauri::command]
pub async fn generate_project_shots(
    app: tauri::AppHandle,
    requests: Vec<MediaRequest>,
) -> Result<ShotTicket, String> {
    let endpoint = validate(&requests).map_err(|e| e.to_string())?;
    let root = app
        .path()
        .app_cache_dir()
        .map_err(|e| e.to_string())?
        .join("media-projects");
    let workspace = Workspace::create(&root, endpoint.clone()).map_err(|e| e.to_string())?;
    let (prompt, nodes) = compile(&workspace, &requests)
        .await
        .map_err(|e| format!("{e:#}"))?;
    let id = if requests[0].dry_run {
        None
    } else {
        tracing::info!("提交本机动态分镜，共 {} 个镜头", nodes.len());
        Some(
            super::super::tools::comfyui_queue_prompt(endpoint, prompt, None)
                .await?
                .prompt_id,
        )
    };
    Ok(ShotTicket { id, nodes })
}

#[cfg(test)]
#[path = "shots_test.rs"]
mod tests;
