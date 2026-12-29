use super::*;

fn sample(kind: Kind) -> MediaRequest {
    MediaRequest {
        kind,
        base_url: super::test_endpoint(),
        prompt: "测试\n\"& % !\"".to_owned(),
        lyrics: String::new(),
        seconds: 5,
        seed: 123,
        dry_run: true,
        first_png: None,
        last_png: None,
        reference_pngs: Vec::new(),
    }
}

#[test]
fn rejects_invalid_requests() {
    let mut r = sample(Kind::Video);
    for url in [
        "https://host",
        "http://localhost@host",
        "http://localhost/path",
        "file:///data",
    ] {
        r.base_url = url.to_owned();
        assert!(r.endpoint().is_err());
    }
    r.base_url = "http://localhost:8188/".to_owned();
    r.seconds = 16;
    assert!(r.endpoint().is_err());
    r.seconds = 4;
    assert!(r.endpoint().is_ok());
    r.prompt = "$asset.file".to_owned();
    assert!(r.endpoint().is_err());
}

#[test]
fn binds_user_fields() {
    let mut r = sample(Kind::Music);
    r.lyrics = "a\nb".to_string();
    let b = r.music();
    let params = &b["pipeline"][0]["params"];
    assert_eq!(params["minimax_music3_text_encode_lyrics"], r.lyrics);
    assert_eq!(params["minimax_music3_text_encode_caption"], r.prompt);
    assert_eq!(params["seed_seed"], 123);
    assert!(r.video(&json!({})).is_err());
}

#[tokio::test]
#[ignore = "需本机 ComfyUI、模板和模型，仅预检"]
async fn local_preflight() -> Result<()> {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("target/media-tests");
    for (kind, frames) in [(Kind::Music, 0), (Kind::Video, 0), (Kind::Video, 2)] {
        let mut request = sample(kind);
        if frames == 2 {
            request.first_png = Some(
                base64::engine::general_purpose::STANDARD
                    .encode(include_bytes!("../../../public/icon.png")),
            );
            request.last_png = request.first_png.clone();
            // 显式启用时验证真实上传，仍不入队。
            request.dry_run = std::env::var("SEEKER_TEST_LOCAL_UPLOAD").as_deref() != Ok("1");
        }
        let workspace = Workspace::create(&root, request.endpoint()?)?;
        let prompt = workspace.compile(&request).await?;
        let serialized = serde_json::to_string(&prompt)?;
        ensure!(
            serialized.contains(&serde_json::to_string(&request.prompt)?),
            "描述没有传入工作流"
        );
        ensure!(
            serialized.contains(match kind {
                Kind::Music => "SaveAudio",
                Kind::Video => "SaveVideo",
            }),
            "缺少输出节点"
        );
        if frames == 2 {
            let scene = prompt
                .as_object()
                .context("工作流为空")?
                .values()
                .find(|n| n["class_type"] == "MiniMaxH3ImageToVideo")
                .context("缺少分镜节点")?;
            for slot in ["first_frame", "last_frame"] {
                let id = scene["inputs"][slot][0].as_str().context("未连接关键帧")?;
                assert_eq!(prompt[id]["class_type"], "LoadImage");
                if !request.dry_run {
                    let name = prompt[id]["inputs"]["image"]
                        .as_str()
                        .context("缺少上传文件名")?;
                    assert!(name.starts_with("seeker-") && name.ends_with(".png"));
                    println!("已绑定测试图片 {name}");
                }
            }
        }
        println!("已验证 {kind:?} {frames}");
    }
    Ok(())
}
