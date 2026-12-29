/**
 * 全局后台任务状态中心（在顶部应用栏实时显示 AI 扩写、ComfyUI 生图等运行状态）
 */
import { createSignal } from "solid-js";

export interface StudioTask {
  id: string;
  label: string;
  detail?: string;
  status: "running" | "done" | "error";
  startedAt: number;
}

const [tasks, setTasks] = createSignal<StudioTask[]>([]);

export function startStudioTask(label: string, detail?: string): string {
  const id = `task-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
  setTasks((prev) => [{ id, label, detail, status: "running" as const, startedAt: Date.now() }, ...prev].slice(0, 8));
  return id;
}

export function updateStudioTask(id: string, detail: string): void {
  setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, detail } : t)));
}

export function finishStudioTask(id: string, status: "done" | "error" = "done", detail?: string): void {
  setTasks((prev) =>
    prev.map((t) => (t.id === id ? { ...t, status, detail: detail ?? t.detail } : t))
  );
  setTimeout(() => {
    setTasks((prev) => prev.filter((t) => t.id !== id));
  }, 3500);
}

export const taskStore = {
  tasks,
  runningCount: () => tasks().filter((t) => t.status === "running").length,
  start: startStudioTask,
  update: updateStudioTask,
  finish: finishStudioTask,
};
