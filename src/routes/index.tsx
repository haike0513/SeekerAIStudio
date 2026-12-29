import { Component, lazy } from "solid-js";
import ChatHomePage from "@/components/ChatHomePage";
const SettingsPage = lazy(() => import("./settings"));
const WorkflowPage = lazy(() => import("./workflow"));
const ModelsPage = lazy(() => import("./models"));
const ChatPage = lazy(() => import("./chat"));
const Library = lazy(() => import("@/components/MediaLibrary"));

// 路由配置接口
export interface RouteConfig {
  path: string;
  component: Component;
  name?: string;
}

// 路由配置数组
export const routes: RouteConfig[] = [
  { path: "/game", component: () => <Library kinds={["game"]}/>, name: "game" },
  { path: "/ebook", component: () => <Library kinds={["ebook"]}/>, name: "ebook" },
  {
    path: "/projects",
    component: lazy(() => import("@/components/CreativeProjects")),
    name: "projects",
  },
  {
    path: "/",
    component: ChatHomePage,
    name: "home",
  },
  {
    path: "/settings",
    component: SettingsPage,
    name: "settings",
  },
  {
    path: "/workflow",
    component: WorkflowPage,
    name: "workflow",
  },
  {
    path: "/models",
    component: ModelsPage,
    name: "models",
  },
  {
    path: "/chat",
    component: ChatPage,
    name: "chat",
  },
  {
    path: "/novel",
    component: lazy(() => import("../features/novel/pages/NovelHome")),
    name: "novel",
  },
  {
    path: "/novel/workshop/:id",
    component: lazy(() => import("../features/novel/pages/NovelWorkshop")),
    name: "novel-workshop",
  },
  {
    path: "/novel/:id",
    component: lazy(() => import("../features/novel/pages/NovelEditor")),
    name: "novel-editor",
  },
  {
    path: "/comic",
    component: lazy(() => import("../features/comic/pages/ComicHome")),
    name: "comic",
  },
  {
    path: "/comic/:id",
    component: lazy(() => import("../features/comic/pages/ComicEditor")),
    name: "comic-editor",
  },
  {
    path: "/audio",
    component: lazy(() => import("../features/audio/pages/AudioHome")),
    name: "audio",
  },
  {
    path: "/audio/:id",
    component: lazy(() => import("../features/audio/pages/AudioEditor")),
    name: "audio-editor",
  },
  {
    path: "/video",
    component: lazy(() => import("../features/video/pages/VideoHome")),
    name: "video",
  },
  {
    path: "/video/:id",
    component: lazy(() => import("../features/video/pages/VideoEditor")),
    name: "video-editor",
  },
];

// 根据路径获取路由配置
export const getRouteByPath = (path: string): RouteConfig | undefined => {
  return routes.find((route) => route.path === path);
};

// 根据名称获取路由配置
export const getRouteByName = (name: string): RouteConfig | undefined => {
  return routes.find((route) => route.name === name);
};
