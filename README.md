# SeekerAIStudio

<div align="center">

![Seeker AI Studio](./public/icon.png)

**下一代 AI 创作工作站**

*让每个人都能成为创作者*

[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Version](https://img.shields.io/badge/version-0.1.0-green.svg)](package.json)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey.svg)]()

[🚀 快速开始](#快速开始) • [📖 文档](#文档) • [🎯 功能](#核心功能) • [🗺️ 路线图](#路线图) • [🤝 贡献](#贡献)

</div>

---

## ✨ 产品简介

**SeekerAIStudio** 是一个基于 AI 技术的一站式创作平台，集成了**小说创作、漫画制作、音频生成、视频编辑、游戏开发**等多媒体创作能力。通过可视化的工作流引擎和智能 Agent 系统，让任何人都能轻松创作专业级内容。

### 🎯 核心理念
- **本地优先**: 敏感数据在本地处理，支持离线使用
- **混合算力**: 本地模型 + 云端 API 智能调度
- **全流程覆盖**: 从灵感到成品的完整创作链路
- **开放生态**: 支持自定义工作流和插件扩展

---

## 🚀 核心功能

### 🤖 AI 对话与工作流
- **多模型支持**: OpenAI、Anthropic、Google、Ollama、本地 GGUF
- **可视化工作流**: 拖拽式构建复杂 AI 逻辑
- **工具调用**: 文件读写、网络请求、代码执行
- **结构化输出**: 强制 JSON Schema 输出

### 📖 小说创作助手
- **智能大纲**: 三级大纲生成与管理
- **角色工坊**: 角色卡创建、关系图谱
- **AI 续写**: Ghost Text 实时建议
- **知识库 (RAG)**: 世界观设定自动检索

### 🎨 漫画创作助手
- **剧本转分镜**: 文字自动拆解为画面描述
- **角色一致性**: LoRA/Seed 锁定同一角色
- **画布编辑器**: 分镜排版、气泡编辑
- **多模型支持**: SD、FLUX、DALL-E 3

### 🎵 音频创作助手
- **多角色 TTS**: 自动分配角色语音
- **情感控制**: 开心、悲伤、愤怒等情绪
- **音效生成**: Text-to-SFX
- **音乐生成**: 风格化 BGM

### 🎬 视频创作助手
- **剧本转视频**: 文字到视频的一键生成
- **I2V 动画**: 静态图转动态视频
- **时间轴编辑**: 多轨剪辑、AI 转场
- **后期处理**: 超分、插帧

### 🎮 游戏开发助手 (规划中)
- **对话树编辑器**: 可视化分支剧情设计
- **多表情立绘**: 同一角色多种表情/姿态
- **场景背景**: 时间/天气变体生成
- **引擎导出**: Ren'Py、Unity、Godot

---

## 📦 技术栈

| 层级 | 技术 |
|------|------|
| **前端框架** | SolidJS + TypeScript |
| **桌面运行时** | Tauri v2 (Rust) |
| **UI 组件** | Kobalte + TailwindCSS |
| **AI SDK** | Vercel AI SDK |
| **本地推理** | llama.cpp (GGUF) |
| **数据存储** | SQLite + JSON Files |

---

## 🛠️ 快速开始

### 环境要求
- **Node.js**: >= 20.0.0
- **pnpm**: >= 8.0.0
- **Rust**: >= 1.75.0 (如需开发后端)
- **系统**: Windows 10+, macOS 11+, 或 Linux

### 安装步骤

```bash
# 1. 克隆仓库
git clone https://github.com/your-org/SeekerAITools.git
cd SeekerAITools

# 2. 安装依赖
pnpm install

# 3. 启动开发服务器
pnpm dev

# 4. (可选) 启动 Tauri 桌面应用
pnpm tauri dev
```

### 构建发布版本

```bash
# 构建 Web 版本
pnpm build

# 构建桌面应用
pnpm tauri build
```

---

## 📖 文档

### 产品文档
- [产品设计文档 (PRD)](docs/product/PRD.md) - 产品愿景、功能规划
- [小说创作助手](docs/product/AIGC_Novel_Generation.md)
- [漫画创作助手](docs/product/AIGC_Comic_Generation.md)
- [音频创作助手](docs/product/AIGC_Audio_Generation.md)
- [视频创作助手](docs/product/AIGC_Video_Generation.md)
- [游戏开发助手](docs/product/AIGC_Game_Generation.md)

### 技术文档
- [技术架构](docs/technical/Architecture.md) - 系统设计、模块划分
- [API 参考](docs/technical/API_Reference.md) - 前后端 API 文档
- [小说模块架构](docs/technical/AIGC_Novel_Architecture.md)
- [漫画模块架构](docs/technical/AIGC_Comic_Architecture.md)
- [音频模块架构](docs/technical/AIGC_Audio_Architecture.md)
- [视频模块架构](docs/technical/AIGC_Video_Architecture.md)

### 设计文档
- [UI/UX 设计系统](docs/design/UIUX.md) - 色彩、排版、组件规范
- [各模块 UI 设计](docs/design/)

### 项目管理
- [产品路线图](docs/roadmap/Roadmap.md) - 里程碑与发布计划
- [开发规范](agents.md) - 代码风格与协作指南

---

## 🗺️ 路线图

```
2026 Q1  ████████░░  统一内核 (AI SDK 集成、本地模型)
2026 Q2  ████░░░░░░  智能体能力 (工具调用、结构化输出)
2026 Q2-Q3 ████░░░░░░  小说创作助手 v1.0
2026 Q3  ███░░░░░░░░  漫画创作助手 v1.0
2026 Q4  ██░░░░░░░░░  音频创作助手 v1.0
2027 Q1  █░░░░░░░░░░  视频创作助手 v1.0
2027 Q2  ░░░░░░░░░░░  生态建设 (创作市场)
```

详见 [完整路线图](docs/roadmap/Roadmap.md)

---

## 📁 项目结构

```
SeekerAITools/
├── docs/                    # 文档目录
│   ├── product/             # 产品文档
│   ├── technical/           # 技术文档
│   ├── design/              # 设计文档
│   └── roadmap/             # 路线图
├── src/                     # 前端源码
│   ├── components/          # 组件
│   ├── features/            # 功能模块
│   │   ├── novel/           # 小说模块
│   │   ├── comic/           # 漫画模块
│   │   ├── audio/           # 音频模块
│   │   └── video/           # 视频模块
│   ├── lib/                 # 工具库
│   └── routes/              # 路由
├── src-tauri/               # Tauri 后端
│   ├── src/                 # Rust 源码
│   └── ai_base/             # AI 推理库
├── public/                  # 静态资源
└── package.json
```

---

## 🤝 贡献

我们欢迎任何形式的贡献！

### 贡献方式
1. **报告 Bug**: 通过 Issues 提交 Bug 报告
2. **功能建议**: 提出新功能的想法
3. **代码贡献**: Fork 仓库，提交 Pull Request
4. **文档完善**: 改进文档和示例

### 开发指南
1. 阅读 [开发规范](agents.md)
2. Fork 仓库并创建功能分支
3. 编写代码和测试
4. 提交 Pull Request

---

## 📄 许可证

本项目采用 [MIT 许可证](LICENSE)。

---

## 🙏 致谢

- [SolidJS](https://www.solidjs.com/) - 响应式前端框架
- [Tauri](https://tauri.app/) - 跨平台桌面框架
- [Vercel AI SDK](https://sdk.vercel.ai/) - AI 集成 SDK
- [Kobalte](https://kobalte.dev/) - 无障碍组件库
- [TailwindCSS](https://tailwindcss.com/) - 原子化 CSS 框架

---

<div align="center">

**Made with ❤️ by SeekerAIStudio Team**

</div>
