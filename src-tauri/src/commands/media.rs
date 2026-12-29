//! 本地媒体生成。只处理已安装的模板，所有用户输入通过项目文件传递。
use anyhow::{bail, ensure, Context, Result};
use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    fs,
    path::{Path, PathBuf},
    process::Stdio,
    time::Duration,
};
use tauri::Manager;
use tokio::process::Command;
use uuid::Uuid;
#[path = "pictures.rs"]
pub mod pictures;
#[path = "shots.rs"]
pub mod shots;

#[derive(Serialize, Deserialize, Clone, Copy, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Music,
    Video,
}

/// 桌面端生成参数，时长以秒计。
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaRequest {
    kind: Kind,
    prompt: String,
    lyrics: String,
    seconds: u32,
    seed: u32,
    base_url: String,
    dry_run: bool,
    first_png: Option<String>,
    last_png: Option<String>,
    #[serde(default)]
    reference_pngs: Vec<String>,
}

impl MediaRequest {
    fn endpoint(&self) -> Result<String> {
        ensure!(
            !self.prompt.trim().is_empty()
                && self.prompt.len() <= 64000
                && self.lyrics.len() <= 64000,
            "请检查描述和歌词的长度"
        );
        ensure!(
            !self.prompt.starts_with('$') && !self.lyrics.starts_with('$'),
            "首字符不能为工作流引用符号"
        );
        ensure!(
            self.last_png.is_none() || self.first_png.is_some(),
            "尾帧需要首帧"
        );
        ensure!(
            self.first_png.is_none() || matches!(self.kind, Kind::Video),
            "只有视频支持关键帧"
        );
        ensure!(
            self.reference_pngs.is_empty()
                || (matches!(self.kind, Kind::Video)
                    && self.first_png.is_none()
                    && self.last_png.is_none()
                    && self.reference_pngs.len() <= 9),
            "参考图视频仅支持 1 到 9 张图片，不能同时设置首尾帧"
        );
        let range = match self.kind {
            Kind::Music => 1..=360,
            Kind::Video => 4..=15,
        };
        ensure!(range.contains(&self.seconds), "生成时长超出范围");
        Self::local_endpoint(&self.base_url)
    }

    fn local_endpoint(base_url: &str) -> Result<String> {
        let url = url::Url::parse(base_url)?;
        ensure!(
            url.scheme() == "http"
                && matches!(url.host_str(), Some("127.0.0.1" | "localhost" | "[::1]"))
                && url.username().is_empty()
                && url.password().is_none()
                && url.path() == "/"
                && url.query().is_none()
                && url.fragment().is_none(),
            "仅支持本机 ComfyUI 的 HTTP 根地址"
        );
        Ok(url.as_str().trim_end_matches('/').to_owned())
    }

    fn music(&self) -> Value {
        json!({"pipeline":[{"fragment":"source","alias":"track","params":{
            "minimax_music3_text_encode_caption":self.prompt,
            "minimax_music3_text_encode_lyrics":self.lyrics,
            "minimax_music3_text_encode_max_duration":self.seconds,
            "seed_seed":self.seed
        }}]})
    }

    fn template(&self) -> &'static str {
        match self.kind {
            Kind::Music => "audio_minimax_music_3.json",
            Kind::Video if !self.reference_pngs.is_empty() => "video_minimax_h3_r2v.json",
            Kind::Video if self.first_png.is_some() => "video_minimax_h3_i2v.json",
            Kind::Video => "video_minimax_h3_t2v.json",
        }
    }

    fn video(&self, params: &Value) -> Result<Value> {
        let fps = params["create_video_fps"]["default"]
            .as_u64()
            .context("模板未提供帧率")?;
        ensure!((1..=120).contains(&fps), "帧率异常");
        // 模板要求长度为 17k+5，帧率沿用模板。
        let n = (self.seconds as u64 * fps).max(5);
        let frames = n + (22 - n % 17) % 17;
        let mut recipe: Value = serde_json::from_str(include_str!("video.recipe.json"))?;
        for (key, src) in [
            ("model", "load_diffusion_model_unet_name"),
            ("encoder", "load_clip_clip_name"),
            ("videoVae", "load_vae_vae_name"),
            ("audioVae", "load_vae_vae_name_2"),
        ] {
            let name = params[src]["default"]
                .as_str()
                .with_context(|| format!("模板缺少 {src}"))?;
            recipe["params"][key]["default"] = json!(name);
        }
        for (key, value) in [
            ("fps", json!(fps)),
            ("frames", json!(frames)),
            ("prompt", json!(self.prompt)),
            ("width", json!(864)),
            ("height", json!(480)),
            ("seed", json!(self.seed)),
        ] {
            recipe["params"][key]["default"] = value;
        }
        Ok(recipe)
    }
}

struct Workspace {
    dir: PathBuf,
    endpoint: String,
    executable: PathBuf,
}

impl Drop for Workspace {
    fn drop(&mut self) {
        // 仅清理本次创建的随机目录，保留 ComfyUI 自己的输出目录。
        if let Err(e) = fs::remove_dir_all(&self.dir) {
            tracing::warn!("清理媒体编译缓存失败: {e}");
        }
    }
}

fn executable() -> Result<PathBuf> {
    let path = std::env::var_os("PATH").context("找不到 PATH")?;
    let names: &[&str] = if cfg!(windows) {
        &["comfy.exe", "comfy.cmd"]
    } else {
        &["comfy"]
    };
    for dir in std::env::split_paths(&path).filter(|p| p.is_absolute()) {
        for name in names {
            let file = dir.join(name);
            if file.is_file() {
                return Ok(file);
            }
        }
    }
    bail!("找不到 comfy CLI，请检查 PATH")
}

impl Workspace {
    fn create(root: &Path, endpoint: String) -> Result<Self> {
        let executable = executable()?;
        fs::create_dir_all(root)?;
        let dir = root.join(Uuid::new_v4().to_string());
        fs::create_dir(&dir)?;
        Ok(Self {
            dir,
            endpoint,
            executable,
        })
    }

    // 参数必须为程序内常量。路径、创作稿和模型名称都不拼接到 shell 命令。
    async fn cli(&self, args: &[&'static str]) -> Result<Value> {
        let mut command = Command::new(&self.executable);
        #[cfg(windows)]
        command.creation_flags(0x08000000);
        command
            .current_dir(&self.dir)
            .env("PYTHONUTF8", "1")
            .env("COMFY_WHERE", "local")
            .env("COMFY_LOCAL_URL", &self.endpoint)
            .arg("--json")
            .args(args)
            .stdin(Stdio::null())
            .kill_on_drop(true);
        let result = tokio::time::timeout(Duration::from_secs(90), command.output())
            .await
            .context("Comfy CLI 超时")?
            .context("无法启动 Comfy CLI")?;
        let response: Value = serde_json::from_slice(&result.stdout).with_context(|| {
            format!(
                "Comfy CLI 输出异常: {}",
                String::from_utf8_lossy(&result.stderr)
                    .chars()
                    .take(400)
                    .collect::<String>()
            )
        })?;
        if !result.status.success() || response["ok"] != true {
            let error = &response["error"];
            bail!(
                "{}: {} {}",
                error["code"].as_str().unwrap_or("comfy"),
                error["message"].as_str().unwrap_or_default(),
                error["hint"].as_str().unwrap_or_default()
            );
        }
        Ok(response["data"].clone())
    }

    fn write(&self, name: &str, data: &Value) -> Result<()> {
        fs::write(self.dir.join(name), serde_json::to_vec(data)?)?;
        Ok(())
    }

    async fn template(&self, filename: &'static str) -> Result<()> {
        let which = self.cli(&["which"]).await?;
        let root = Path::new(
            which["workspace_path"]
                .as_str()
                .context("请先配置本机 ComfyUI 工作区")?,
        );
        ensure!(root.is_absolute(), "工作区路径无效");
        let mut packages = vec![
            root.join(".venv/Lib/site-packages"),
            root.join("../python_embeded/Lib/site-packages"),
        ];
        for path in fs::read_dir(root.join(".venv/lib"))
            .into_iter()
            .flatten()
            .flatten()
        {
            if path.file_name().to_string_lossy().starts_with("python") {
                packages.push(path.path().join("site-packages"));
            }
        }
        let template = packages
            .into_iter()
            .map(|p| {
                p.join("comfyui_workflow_templates_json/templates")
                    .join(filename)
            })
            .find(|p| p.is_file())
            .with_context(|| format!("本机模板库中缺少 {filename}"))?;
        fs::copy(template, self.dir.join("source.json"))?;
        self.cli(&["workflow", "decompose", "source.json", "--name", "source"])
            .await?;
        Ok(())
    }

    // 仅传输画布重编码后的 PNG。禁止代理和重定向，文件名由本地生成。
    async fn frame(&self, encoded: &str, dry_run: bool) -> Result<Option<String>> {
        ensure!(encoded.len() <= 4_000_000, "关键帧过大");
        let bytes = base64::engine::general_purpose::STANDARD.decode(encoded)?;
        ensure!(
            bytes.starts_with(b"\x89PNG\r\n\x1a\n") && bytes.len() > 32,
            "关键帧格式无效"
        );
        if dry_run {
            // 预检使用 LoadImage 默认选项，仅检查节点和连线。
            return Ok(None);
        }
        let name = format!("seeker-{}.png", Uuid::new_v4());
        let part = reqwest::multipart::Part::bytes(bytes)
            .file_name(name.clone())
            .mime_str("image/png")?;
        let response: Value = reqwest::Client::builder()
            .redirect(reqwest::redirect::Policy::none())
            .no_proxy()
            .timeout(Duration::from_secs(30))
            .build()?
            .post(format!("{}/upload/image", self.endpoint))
            .multipart(reqwest::multipart::Form::new().part("image", part))
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?;
        ensure!(
            response["name"] == name && response["subfolder"] == "" && response["type"] == "input",
            "关键帧上传返回异常"
        );
        Ok(Some(name))
    }

    async fn video_recipe<'a>(
        &self,
        request: &'a MediaRequest,
        params: &Value,
        uploaded: &mut std::collections::HashMap<&'a str, String>,
    ) -> Result<Value> {
        self.attach_frames(
            request.video(params)?,
            request.dry_run,
            request.reference_pngs.iter().map(String::as_str).collect(),
            request.first_png.as_deref(),
            request.last_png.as_deref(),
            uploaded,
        )
        .await
    }

    async fn attach_frames<'a>(
        &self,
        mut recipe: Value,
        dry_run: bool,
        references: Vec<&'a str>,
        first: Option<&'a str>,
        last: Option<&'a str>,
        uploaded: &mut std::collections::HashMap<&'a str, String>,
    ) -> Result<Value> {
        let ops = recipe["ops"].as_array_mut().context("视频配方缺少操作")?;
        let mut frames = Vec::new();
        if !references.is_empty() {
            let scene = ops
                .iter_mut()
                .find(|op| op["as"] == "scene" && op["op"] == "add_node")
                .context("缺少视频调节节点")?;
            scene["class_type"] = json!("MiniMaxH3ReferenceToVideo");
            ops.push(
                json!({"op":"set_widget","node":"scene","widget":"ref_image_size","value":"match"}),
            );
            for (i, data) in references.into_iter().enumerate() {
                frames.push((
                    format!("reference{i}"),
                    format!("ref_images.ref_image_{i}"),
                    data,
                ));
            }
        } else {
            for (slot, data) in [("first_frame", first), ("last_frame", last)] {
                if let Some(data) = data {
                    frames.push((slot.to_owned(), slot.to_owned(), data));
                }
            }
        }
        for (alias, slot, data) in frames {
            let name = if let Some(name) = uploaded.get(data) {
                Some(name.clone())
            } else {
                let name = self.frame(data, dry_run).await?;
                if let Some(ref name) = name {
                    uploaded.insert(data, name.clone());
                }
                name
            };
            ops.push(json!({"op":"add_node","class_type":"LoadImage","as":alias}));
            if let Some(name) = name {
                ops.push(json!({"op":"set_widget","node":alias,"widget":"image","value":name}));
            }
            ops.push(
                json!({"op":"connect","from":format!("{alias}.0"),"to":format!("scene.{slot}")}),
            );
        }
        Ok(recipe)
    }

    async fn compile(&self, request: &MediaRequest) -> Result<Value> {
        self.cli(&["project", "init", "--where", "local"]).await?;
        self.template(request.template()).await?;
        let fragment: Value =
            serde_json::from_slice(&fs::read(self.dir.join("fragments/source.json"))?)?;
        let params = &fragment["_fragment"]["params"];
        match request.kind {
            Kind::Music => {
                let blueprint = request.music();
                let fields = blueprint["pipeline"][0]["params"]
                    .as_object()
                    .context("无效蓝图")?;
                ensure!(
                    fields.keys().all(|k| !params[k].is_null()),
                    "音乐模板参数不兼容"
                );
                self.write("blueprints/track.yaml", &blueprint)?;
                self.cli(&[
                    "workflow",
                    "compose",
                    "blueprints/track.yaml",
                    "--out",
                    "scene.json",
                ])
                .await?;
            }
            Kind::Video => {
                self.apply_video(
                    &self
                        .video_recipe(request, params, &mut Default::default())
                        .await?,
                )
                .await?;
            }
        }
        self.preflight().await
    }

    async fn apply_video(&self, recipe: &Value) -> Result<Value> {
        self.write("video.recipe.json", recipe)?;
        self.write(
            "scene.json",
            &json!({"nodes":[],"links":[],"last_node_id":0,"last_link_id":0,"version":0.4}),
        )?;
        let result = self
            .cli(&[
                "workflow",
                "apply",
                "scene.json",
                "--ops",
                "video.recipe.json",
                "--ack",
                "summary",
            ])
            .await?;
        Ok(result["aliases"].clone())
    }

    async fn preflight(&self) -> Result<Value> {
        let mut result = self
            .cli(&["run", "--workflow", "scene.json", "--print-prompt"])
            .await?;
        let prompt = result["prompt"].take();
        ensure!(
            prompt.as_object().is_some_and(|p| !p.is_empty()),
            "未能生成工作流"
        );
        self.write("preflight.json", &prompt)?;
        let report = self
            .cli(&["workflow", "validate", "--workflow", "preflight.json"])
            .await?;
        ensure!(
            report["valid"] == true
                && report["spends_credits"] == false
                && report["partner_nodes"]
                    .as_array()
                    .is_some_and(Vec::is_empty),
            "仅支持已验证且不包含计费节点的本地工作流"
        );
        Ok(prompt)
    }
}

/// 预检或提交本地音视频任务。预检不执行推理。
#[tauri::command]
pub async fn generate_project_media(
    app: tauri::AppHandle,
    request: MediaRequest,
) -> Result<Option<String>, String> {
    let endpoint = request.endpoint().map_err(|e| e.to_string())?;
    let root = app
        .path()
        .app_cache_dir()
        .map_err(|e| e.to_string())?
        .join("media-projects");
    let workspace = Workspace::create(&root, endpoint.clone()).map_err(|e| e.to_string())?;
    let prompt = workspace
        .compile(&request)
        .await
        .map_err(|e| format!("{e:#}"))?;
    if request.dry_run {
        return Ok(None);
    }
    tracing::info!("提交本地媒体任务 {:?}", request.kind);
    let result = super::tools::comfyui_queue_prompt(endpoint, prompt, None).await?;
    Ok(Some(result.prompt_id))
}

#[cfg(test)]
fn test_endpoint() -> String {
    std::env::var("SEEKER_TEST_COMFY_URL").unwrap_or_else(|_| "http://127.0.0.1:8188".to_owned())
}

#[cfg(test)]
#[path = "media_test.rs"]
mod media_test;
