/**
 * 外部工具库接口统一导出（ComfyUI / Stable Diffusion WebUI / 自定义工具服务）
 */

export {
  toolStore,
  updateComfyUIConfig,
  updateSDWebUIConfig,
  addCustomToolEndpoint,
  removeCustomToolEndpoint,
  resetToolServices,
  type ToolServiceType,
  type ComfyUIConfig,
  type SDWebUIConfig,
  type CustomToolEndpoint,
  type ToolServicesState,
} from "./tool-store";

export {
  getComfyUISystemStats,
  checkComfyUIHealth,
  getComfyUIObjectInfo,
  getComfyUICheckpoints,
  getComfyUILoras,
  getComfyUISamplers,
  queueComfyUIPrompt,
  getComfyUIHistory,
  getComfyUIQueue,
  interruptComfyUI,
  fetchComfyUIImageDataUrl,
  buildComfyUITxt2ImgWorkflow,
  runComfyUIWorkflow,
  generateComfyUIImage,
  type ComfyUISystemStats,
  type ComfyUITxt2ImgParams,
  type ComfyUIImageOutput,
  type ComfyUIGenerateResult,
} from "./comfyui-client";

export {
  checkSDWebUIHealth,
  getSDWebUIModels,
  generateSDWebUIImage,
  type SDWebUIModel,
  type SDWebUITxt2ImgParams,
  type SDWebUITxt2ImgResult,
} from "./sd-webui-client";
