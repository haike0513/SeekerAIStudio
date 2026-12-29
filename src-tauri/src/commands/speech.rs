//! 本机离线配音。只接受纯文本与系统语音标识，不解析 SSML 或外部资源。
use anyhow::{ensure, Result};
use serde::{Deserialize, Serialize};

/// 当前设备可用的离线声音。
#[derive(Serialize, Deserialize)]
pub struct Voice {
    id: String,
    name: String,
    language: String,
}

fn validate(text: &str, voice: &str, rate: f64) -> Result<()> {
    ensure!(
        !text.trim().is_empty() && text.chars().count() <= 500 && !text.contains('\0'),
        "台词长度应为 1 到 500 字"
    );
    ensure!(
        !voice.is_empty() && voice.len() <= 1024 && (0.5..=2.0).contains(&rate),
        "语音或语速无效"
    );
    Ok(())
}

#[cfg(windows)]
mod local {
    use super::*;
    use windows::{
        core::HSTRING,
        Media::SpeechSynthesis::SpeechSynthesizer,
        Storage::Streams::DataReader,
        Win32::System::WinRT::{RoInitialize, RoUninitialize, RO_INIT_MULTITHREADED},
    };

    struct Apartment;
    impl Apartment {
        fn init() -> Result<Self> {
            // 在阻塞线程上初始化，确保在同一线程释放全部 WinRT 对象。
            unsafe {
                RoInitialize(RO_INIT_MULTITHREADED)?;
            }
            Ok(Self)
        }
    }
    impl Drop for Apartment {
        fn drop(&mut self) {
            unsafe { RoUninitialize() }
        }
    }

    // 缓存的系统语音工厂需要持续有效的运行环境，不能在每句之间反复卸载。
    thread_local! {
        static APARTMENT: Result<Apartment> = Apartment::init();
    }
    fn initialize() -> Result<()> {
        APARTMENT.with(|state| {
            state
                .as_ref()
                .map(|_| ())
                .map_err(|err| anyhow::anyhow!("{err}"))
        })
    }

    pub(super) fn list() -> Result<Vec<Voice>> {
        initialize()?;
        let voices = SpeechSynthesizer::AllVoices()?;
        (0..voices.Size()?)
            .map(|i| {
                let voice = voices.GetAt(i)?;
                Ok(Voice {
                    id: String::try_from(voice.Id()?)?,
                    name: String::try_from(voice.DisplayName()?)?,
                    language: String::try_from(voice.Language()?)?,
                })
            })
            .collect()
    }

    pub(super) fn speak(text: &str, id: &str, rate: f64) -> Result<Vec<u8>> {
        validate(text, id, rate)?;
        initialize()?;
        let voices = SpeechSynthesizer::AllVoices()?;
        let engine = SpeechSynthesizer::new()?;
        for i in 0..voices.Size()? {
            let voice = voices.GetAt(i)?;
            if voice.Id()? != id {
                continue;
            }
            engine.SetVoice(&voice)?;
            engine.Options()?.SetSpeakingRate(rate)?;
            let stream = engine
                .SynthesizeTextToStreamAsync(&HSTRING::from(text))?
                .join()?;
            let size = stream.Size()?;
            ensure!((44..=32 * 1024 * 1024).contains(&size), "配音长度异常");
            let reader = DataReader::CreateDataReader(&stream.GetInputStreamAt(0)?)?;
            ensure!(
                reader.LoadAsync(size as u32)?.join()? as u64 == size,
                "配音读取不完整"
            );
            let mut data = vec![0; size as usize];
            reader.ReadBytes(&mut data)?;
            ensure!(
                &data[..4] == b"RIFF" && &data[8..12] == b"WAVE",
                "语音格式无效"
            );
            reader.Close()?;
            stream.Close()?;
            engine.Close()?;
            return Ok(data);
        }
        anyhow::bail!("设备未安装所选语音")
    }
}
#[cfg(not(windows))]
mod local {
    use super::*;
    pub(super) fn list() -> Result<Vec<Voice>> {
        Ok(Vec::new())
    }
    pub(super) fn speak(text: &str, id: &str, rate: f64) -> Result<Vec<u8>> {
        validate(text, id, rate)?;
        anyhow::bail!("当前系统暂不支持离线配音")
    }
}

// 系统语音服务在同一条长驻线程上串行使用，避免线程池空闲回收后失去运行环境。
async fn in_worker<T: Send + 'static>(
    job: impl FnOnce() -> Result<T> + Send + 'static,
) -> Result<T, String> {
    use std::sync::{
        mpsc::{sync_channel, SyncSender},
        OnceLock,
    };
    type Task = Box<dyn FnOnce() + Send>;
    static WORKER: OnceLock<Result<SyncSender<Task>, String>> = OnceLock::new();
    let worker = WORKER
        .get_or_init(|| {
            let (tx, rx) = sync_channel::<Task>(8);
            std::thread::Builder::new()
                .name("project-voice".into())
                .spawn(move || {
                    for task in rx {
                        task()
                    }
                })
                .map_err(|e| e.to_string())?;
            Ok(tx)
        })
        .as_ref()
        .map_err(Clone::clone)?;
    let (reply, result) = tokio::sync::oneshot::channel();
    worker
        .try_send(Box::new(move || {
            if !reply.is_closed() {
                let _ = reply.send(job());
            }
        }))
        .map_err(|_| "语音服务繁忙，请稍后再试".to_string())?;
    result
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())
}

/// 查询系统已安装的声音。
#[tauri::command]
pub async fn project_voices() -> Result<Vec<Voice>, String> {
    in_worker(local::list).await
}

/// 合成一句台词，以 WAV 二进制直接返回到项目。
#[tauri::command]
pub async fn speak_project_line(
    text: String,
    voice: String,
    rate: f64,
) -> Result<tauri::ipc::Response, String> {
    validate(&text, &voice, rate).map_err(|e| e.to_string())?;
    in_worker(move || local::speak(&text, &voice, rate))
        .await
        .map(tauri::ipc::Response::new)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn limits() {
        assert!(validate(" ", "a", 1.).is_err());
        assert!(validate(&"字".repeat(501), "a", 1.).is_err());
        assert!(validate("旁白", "a", f64::NAN).is_err());
        assert!(validate("旁白", "a", 1.2).is_ok());
    }
    #[cfg(windows)]
    #[tokio::test]
    #[ignore = "需要已安装的 Windows 系统语音"]
    async fn offline_wav() -> Result<()> {
        let voices = project_voices().await.map_err(anyhow::Error::msg)?;
        ensure!(!voices.is_empty(), "未安装语音");
        for v in voices
            .iter()
            .filter(|v| v.language.starts_with("zh"))
            .take(1)
            .chain(voices.first())
        {
            let v_id = v.id.clone();
            let zh = v.language.starts_with("zh");
            let data = in_worker(move || {
                local::speak(
                    if zh {
                        "天亮了，我们出发。"
                    } else {
                        "Time to go."
                    },
                    &v_id,
                    1.1,
                )
            })
            .await
            .map_err(anyhow::Error::msg)?;
            println!("{} {} {}", v.name, v.language, data.len());
            assert!(data.len() > 5000);
        }
        assert!(speak_project_line("test".into(), "missing".into(), 1.)
            .await
            .is_err());
        let id = voices[0].id.clone();
        let (a, b) = tokio::join!(
            speak_project_line("One".into(), id.clone(), 1.),
            speak_project_line("Two".into(), id, 1.2)
        );
        assert!(a.is_ok() && b.is_ok());
        Ok(())
    }
}
