/**
 * 外部工具服务配置 Store（SolidJS 2.0）
 */

import { createStore } from "solid-js";
import { makePersisted } from "@solid-primitives/storage";

export type ToolServiceType = "comfyui" | "sd-webui" | "custom-http";

export interface ComfyUIConfig {
  enabled: boolean;
  baseUrl: string;
  defaultCheckpoint: string;
  defaultWidth: number;
  defaultHeight: number;
  defaultSteps: number;
  defaultCfg: number;
  defaultSampler: string;
  defaultScheduler: string;
}

export interface SDWebUIConfig {
  enabled: boolean;
  baseUrl: string;
  apiKey?: string;
  defaultModel: string;
  defaultWidth: number;
  defaultHeight: number;
  defaultSteps: number;
  defaultCfg: number;
  defaultSampler: string;
}

export interface CustomToolEndpoint {
  id: string;
  name: string;
  baseUrl: string;
  apiKey?: string;
  description?: string;
  enabled: boolean;
}

export interface ToolServicesState {
  comfyui: ComfyUIConfig;
  sdWebui: SDWebUIConfig;
  customEndpoints: CustomToolEndpoint[];
}

const initialToolState: ToolServicesState = {
  comfyui: {
    enabled: false,
    baseUrl: "http://127.0.0.1:8188",
    defaultCheckpoint: "",
    defaultWidth: 1024,
    defaultHeight: 1024,
    defaultSteps: 20,
    defaultCfg: 7,
    defaultSampler: "euler",
    defaultScheduler: "normal",
  },
  sdWebui: {
    enabled: false,
    baseUrl: "http://127.0.0.1:7860",
    apiKey: "",
    defaultModel: "",
    defaultWidth: 1024,
    defaultHeight: 1024,
    defaultSteps: 20,
    defaultCfg: 7,
    defaultSampler: "Euler a",
  },
  customEndpoints: [],
};

const [toolState, setToolState] = makePersisted(
  createStore<ToolServicesState>(initialToolState),
  {
    name: "seeker_tool_services_store",
    serialize: (v) => JSON.stringify(v),
    deserialize: (v) => {
      try {
        const parsed = JSON.parse(v) as Partial<ToolServicesState>;
        return {
          comfyui: { ...initialToolState.comfyui, ...(parsed.comfyui || {}) },
          sdWebui: { ...initialToolState.sdWebui, ...(parsed.sdWebui || {}) },
          customEndpoints: Array.isArray(parsed.customEndpoints) ? parsed.customEndpoints : [],
        };
      } catch {
        return initialToolState;
      }
    },
  }
);

export function updateComfyUIConfig(updates: Partial<ComfyUIConfig>): void {
  setToolState((s) => {
    Object.assign(s.comfyui, updates);
  });
}

export function updateSDWebUIConfig(updates: Partial<SDWebUIConfig>): void {
  setToolState((s) => {
    Object.assign(s.sdWebui, updates);
  });
}

export function addCustomToolEndpoint(endpoint: CustomToolEndpoint): void {
  setToolState((s) => {
    s.customEndpoints.push(endpoint);
  });
}

export function removeCustomToolEndpoint(id: string): void {
  setToolState((s) => {
    s.customEndpoints = s.customEndpoints.filter((e) => e.id !== id);
  });
}

export function resetToolServices(): void {
  setToolState(() => ({
    comfyui: { ...initialToolState.comfyui },
    sdWebui: { ...initialToolState.sdWebui },
    customEndpoints: [],
  }));
}

export const toolStore = {
  get state() {
    return toolState;
  },
  updateComfyUIConfig,
  updateSDWebUIConfig,
  addCustomToolEndpoint,
  removeCustomToolEndpoint,
  resetToolServices,
};

export default toolStore;
