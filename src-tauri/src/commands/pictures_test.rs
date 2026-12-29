use super::*;

fn sample() -> PictureRequest {
    PictureRequest {
        base_url: super::super::test_endpoint(),
        dry_run: true,
        width: 768,
        height: 1024,
        references: vec![],
        items: vec![
            Item {
                prompt: "远山与湖泊".to_owned(),
                seed: 17,
                images: vec![],
            },
            Item {
                prompt: "近景，树叶\n& \"雨\"".to_owned(),
                seed: 18,
                images: vec![],
            },
        ],
    }
}

#[tokio::test]
#[ignore = "需本机 ComfyUI 多参考图模型，只预检"]
async fn still_preflight() -> Result<()> {
    use base64::Engine;
    let mut r = sample();
    r.references = vec![base64::engine::general_purpose::STANDARD
        .encode(include_bytes!("../../../public/icon.png"))];
    assert!(r.blueprint().is_err());
    r.items[0].images = vec![0; 9];
    r.items[1].images = vec![1];
    assert!(r.blueprint().is_err());
    r.items[1].images = vec![0];
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("target/media-tests");
    let workspace = Workspace::create(&root, MediaRequest::local_endpoint(&r.base_url)?)?;
    let (graph, nodes) = r.compile(&workspace).await?;
    for (i, id) in nodes.iter().enumerate() {
        let mut n = &graph[id];
        for key in ["images", "image", "samples", "latent_image"] {
            n = &graph[n["inputs"][key][0].as_str().context("缺少输入")?];
            if key == "images" {
                assert_eq!(n["class_type"], "ImageFromBatch");
                assert_eq!(n["inputs"]["batch_index"], 2);
            }
        }
        assert_eq!(n["class_type"], "MiniMaxH3ReferenceToVideo");
        assert_eq!(n["inputs"]["length"], 5);
        assert_eq!(n["inputs"]["width"], 768);
        assert_eq!(n["inputs"]["prompt"], r.items[i].prompt);
        assert_eq!(n["inputs"]["ref_images.ref_image_8"].is_array(), i == 0);
    }
    Ok(())
}

#[test]
fn rejects_invalid_batch() -> Result<()> {
    let mut r = sample();
    let b = r.blueprint()?;
    assert_eq!(b["foreach"][1]["seed"], 18);
    r.width = u32::MAX;
    assert!(r.blueprint().is_err());
    r.width = 768;
    r.items[1].prompt = "$asset.private".into();
    assert!(r.blueprint().is_err());
    r.items.clear();
    assert!(r.blueprint().is_err());
    Ok(())
}

#[tokio::test]
#[ignore = "需本机运行 ComfyUI，检查真实模板和节点，不执行推理"]
async fn picture_preflight() -> Result<()> {
    let request = sample();
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("target/media-tests");
    let workspace = Workspace::create(&root, MediaRequest::local_endpoint(&request.base_url)?)?;
    let (graph, nodes) = request.compile(&workspace).await?;
    assert_eq!(nodes.len(), 2);
    let values = graph.as_object().context("工作流为空")?;
    for (i, id) in nodes.iter().enumerate() {
        assert_eq!(
            graph[id]["inputs"]["filename_prefix"],
            format!("SeekerIllustrations/shot{i}")
        );
        assert!(values
            .values()
            .any(|v| v["inputs"]["text"] == request.items[i].prompt));
        assert!(values
            .values()
            .any(|v| v["inputs"]["seed"] == request.items[i].seed));
    }
    Ok(())
}
