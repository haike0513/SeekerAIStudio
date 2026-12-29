use super::*;
use base64::Engine;
use std::path::Path;

fn sample(i: u32) -> MediaRequest {
    let frame = base64::engine::general_purpose::STANDARD
        .encode(include_bytes!("../../../public/icon.png"));
    MediaRequest {
        kind: Kind::Video,
        base_url: super::super::test_endpoint(),
        dry_run: true,
        reference_pngs: Vec::new(),
        first_png: Some(frame.clone()),
        last_png: (i % 2 == 0).then_some(frame),
        prompt: format!("第{i}个镜头，缓慢推进"),
        lyrics: String::new(),
        seconds: 4 + i,
        seed: i,
    }
}

fn reference(n: usize) -> MediaRequest {
    let mut r = sample(1);
    r.reference_pngs = vec![r.first_png.take().expect("测试图片"); n];
    r.prompt = "Use <Picture 1> as the character reference".into();
    r
}

#[tokio::test]
#[ignore = "需要本机参考图模型，仅验证工作流"]
async fn reference_shots() -> Result<()> {
    let requests = [reference(9), reference(2)];
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("target/media-tests");
    let workspace = Workspace::create(&root, validate(&requests)?)?;
    let (prompt, nodes) = compile(&workspace, &requests).await?;
    for (i, id) in nodes.iter().enumerate() {
        let mut node = &prompt[id];
        for input in ["video", "images", "samples", "latent_image"] {
            node = &prompt[node["inputs"][input][0].as_str().context("缺少连线")?];
        }
        assert_eq!(node["class_type"], "MiniMaxH3ReferenceToVideo");
        assert!(node["inputs"]["vae"].is_array());
        for j in 0..requests[i].reference_pngs.len() {
            let loader = node["inputs"][format!("ref_images.ref_image_{j}")][0]
                .as_str()
                .context("参考图未接入")?;
            assert_eq!(prompt[loader]["class_type"], "LoadImage");
        }
    }
    Ok(())
}

#[test]
fn rejects_mixed_batches() {
    assert!(validate(&[reference(10)]).is_err());
    assert!(validate(&[reference(2), sample(1)]).is_err());
    let mut conflict = reference(1);
    conflict.first_png = Some("invalid".into());
    assert!(conflict.endpoint().is_err());
    assert!(validate(&[]).is_err());
    assert!(validate(&(0..9).map(sample).collect::<Vec<_>>()).is_err());
    let mut r = sample(0);
    r.dry_run = false;
    assert!(validate(&[r, sample(1)]).is_err());
    let mut r = sample(0);
    r.first_png = None;
    assert!(validate(&[r]).is_err());
}

#[tokio::test]
#[ignore = "需要本机 ComfyUI 和视频模板，不上传图片或执行推理"]
async fn eight_shots() -> Result<()> {
    let requests = (0..8).map(sample).collect::<Vec<_>>();
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("target/media-tests");
    let workspace = Workspace::create(&root, validate(&requests)?)?;
    let (prompt, nodes) = compile(&workspace, &requests).await?;
    assert_eq!(nodes.len(), 8);
    let graph = prompt.as_object().context("预检未返回节点")?;
    assert_eq!(
        graph
            .values()
            .filter(|n| n["class_type"] == "UNETLoader")
            .count(),
        1
    );
    for (i, id) in nodes.iter().enumerate() {
        let mut n = &prompt[id];
        for input in ["video", "images", "samples", "latent_image"] {
            let src = n["inputs"][input][0]
                .as_str()
                .with_context(|| format!("无法定位 {input}"))?;
            n = &prompt[src];
        }
        assert_eq!(n["inputs"]["prompt"], requests[i].prompt);
        assert!(n["inputs"]["first_frame"].is_array());
        assert_eq!(n["inputs"]["last_frame"].is_array(), i % 2 == 0);
    }
    println!("已验证 {} 个镜头，共 {} 个节点", nodes.len(), graph.len());
    Ok(())
}
