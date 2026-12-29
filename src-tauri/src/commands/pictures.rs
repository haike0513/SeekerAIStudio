//! 通过同一个 ComfyUI 工作流生成一组插图，保留每个条目的保存节点标识。
use super::{MediaRequest, Workspace};
use anyhow::{ensure, Context, Result};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashSet;
use tauri::Manager;

#[derive(Deserialize)]
struct Item {
    prompt: String,
    seed: u32,
    #[serde(default)]
    images: Vec<usize>,
}

/// 批量绘图输入。尺寸必须是 16 的倍数。
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PictureRequest {
    base_url: String,
    dry_run: bool,
    width: u32,
    height: u32,
    items: Vec<Item>,
    #[serde(default)]
    references: Vec<String>,
}

/// 顺序与输入相同的节点列表，预检时没有任务编号。
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Ticket {
    id: Option<String>,
    nodes: Vec<String>,
}

impl PictureRequest {
    fn blueprint(&self) -> Result<Value> {
        ensure!(
            (1..=24).contains(&self.items.len()),
            "每批支持 1 至 24 张图片"
        );
        ensure!(
            [self.width, self.height]
                .iter()
                .all(|v| (256..=1536).contains(v) && v % 16 == 0)
                && self.width * self.height <= 1_572_864,
            "图片尺寸超出范围"
        );
        if self.references.is_empty() {
            ensure!(
                self.items.iter().all(|i| i.images.is_empty()),
                "缺少设定图片"
            );
        } else {
            ensure!(
                self.items.len() <= 8
                    && self.references.len() <= 24
                    && self.width % 32 == 0
                    && self.height % 32 == 0,
                "参考图批次的数量或尺寸无效"
            );
            ensure!(
                self.items.iter().all(|i| (1..=9).contains(&i.images.len())
                    && i.images.iter().all(|&n| n < self.references.len())),
                "每项需要 1 至 9 张有效参考图"
            );
        }
        let mut rows = Vec::new();
        for (n, item) in self.items.iter().enumerate() {
            ensure!(
                !item.prompt.trim().is_empty()
                    && item.prompt.len() <= 16000
                    && !item.prompt.starts_with('$'),
                "第 {} 条提示词无效",
                n + 1
            );
            rows.push(json!({"id":format!("shot{n}"),"text":item.prompt,"seed":item.seed}));
        }
        Ok(json!({
            "output_prefix":"SeekerIllustrations",
            "foreach":rows,
            "pipeline":[{"fragment":"source","alias":"art","params":{
                "clip_text_encode_prompt_text":"$item.text",
                "ksampler_seed":"$item.seed",
                "emptysd3latentimage_batch_size":1,
                "emptysd3latentimage_width":self.width,
                "emptysd3latentimage_height":self.height
            }}]
        }))
    }

    // 沿用多参考图配方的采样部分，仅解码最短序列并保存中间一帧。
    async fn reference_stills(&self, workspace: &Workspace) -> Result<(Value, Vec<String>)> {
        workspace.template("video_minimax_h3_r2v.json").await?;
        let source: Value =
            serde_json::from_slice(&std::fs::read(workspace.dir.join("fragments/source.json"))?)?;
        let mut batch = Vec::new();
        let mut uploaded = Default::default();
        for (i, item) in self.items.iter().enumerate() {
            let request = MediaRequest {
                base_url: self.base_url.clone(),
                kind: super::Kind::Video,
                dry_run: self.dry_run,
                seconds: 0,
                seed: item.seed,
                prompt: item.prompt.clone(),
                lyrics: String::new(),
                first_png: None,
                last_png: None,
                reference_pngs: vec![],
            };
            let mut recipe = request.video(&source["_fragment"]["params"])?;
            recipe["params"]["width"]["default"] = json!(self.width);
            recipe["params"]["height"]["default"] = json!(self.height);
            let ops = recipe["ops"].as_array_mut().context("配方无效")?;
            ops.retain(|op| {
                !["as", "node", "from", "to"].iter().any(|key| {
                    op[*key].as_str().is_some_and(|s| {
                        matches!(
                            s.split('.').next(),
                            Some("sound" | "audio" | "video" | "save")
                        )
                    })
                })
            });
            ops.extend([
                json!({"op":"add_node","class_type":"ImageFromBatch","as":"still"}),
                json!({"op":"set_widget","node":"still","widget":"batch_index","value":2}),
                json!({"op":"set_widget","node":"still","widget":"length","value":1}),
                json!({"op":"connect","from":"image.0","to":"still.image"}),
                json!({"op":"add_node","class_type":"SaveImage","as":"save"}),
                json!({"op":"set_widget","node":"save","widget":"filename_prefix","value":format!("SeekerIllustrations/shot{i}")}),
                json!({"op":"connect","from":"still.0","to":"save.images"})
            ]);
            let refs = item
                .images
                .iter()
                .map(|&n| self.references[n].as_str())
                .collect();
            let recipe = workspace
                .attach_frames(recipe, self.dry_run, refs, None, None, &mut uploaded)
                .await?;
            super::shots::append_branch(&mut batch, &recipe, i)?;
        }
        let aliases = workspace.apply_video(&Value::Array(batch)).await?;
        let prompt = workspace.preflight().await?;
        let mut nodes = Vec::new();
        for i in 0..self.items.len() {
            let id = aliases[format!("shot{i}_save")]
                .as_u64()
                .context("缺少保存节点")?
                .to_string();
            ensure!(
                prompt[&id]["class_type"] == "SaveImage" && !nodes.contains(&id),
                "分镜输出无效"
            );
            nodes.push(id);
        }
        Ok((prompt, nodes))
    }

    async fn compile(&self, workspace: &Workspace) -> Result<(Value, Vec<String>)> {
        let source = self.blueprint()?;
        workspace
            .cli(&["project", "init", "--where", "local"])
            .await?;
        if !self.references.is_empty() {
            return self.reference_stills(workspace).await;
        }
        workspace.template("image_z_image_turbo.json").await?;
        workspace.write("blueprints/pictures.yaml", &source)?;
        let result = workspace
            .cli(&[
                "workflow",
                "compose",
                "blueprints/pictures.yaml",
                "--out",
                "scene.json",
            ])
            .await?;
        let prompt = workspace.preflight().await?;
        let mut nodes = Vec::new();
        for i in 0..self.items.len() {
            let id = result["item_map"][format!("shot{i}")]["save_node"]
                .as_str()
                .context("无法定位分镜输出节点")?;
            ensure!(prompt[id]["class_type"] == "SaveImage", "分镜输出类型无效");
            nodes.push(id.to_owned());
        }
        ensure!(
            nodes.iter().collect::<HashSet<_>>().len() == nodes.len(),
            "输出节点重复"
        );
        Ok((prompt, nodes))
    }
}

/// 仅运行本机已验证的免费模板，预检不会入队。
#[tauri::command]
pub async fn generate_project_pictures(
    app: tauri::AppHandle,
    request: PictureRequest,
) -> Result<Ticket, String> {
    let endpoint = MediaRequest::local_endpoint(&request.base_url).map_err(|e| e.to_string())?;
    let root = app
        .path()
        .app_cache_dir()
        .map_err(|e| e.to_string())?
        .join("media-projects");
    let workspace = Workspace::create(&root, endpoint.clone()).map_err(|e| e.to_string())?;
    let (prompt, nodes) = request
        .compile(&workspace)
        .await
        .map_err(|e| format!("{e:#}"))?;
    let id = if request.dry_run {
        None
    } else {
        tracing::info!("提交本地批量绘图，共 {} 张", nodes.len());
        Some(
            super::super::tools::comfyui_queue_prompt(endpoint, prompt, None)
                .await?
                .prompt_id,
        )
    };
    Ok(Ticket { id, nodes })
}

#[cfg(test)]
#[path = "pictures_test.rs"]
mod pictures_test;
