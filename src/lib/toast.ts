/**
 * 全局轻量 Toast 通知状态
 */
import { createSignal } from "solid-js";

export type ToastVariant = "success" | "error" | "info";

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant: ToastVariant;
}

const [toasts, setToasts] = createSignal<ToastItem[]>([]);

export function showToast(
  title: string,
  options?: { description?: string; variant?: ToastVariant; durationMs?: number }
) {
  const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const item: ToastItem = {
    id,
    title,
    description: options?.description,
    variant: options?.variant ?? "info",
  };

  setToasts((prev) => [...prev.slice(-3), item]);

  const duration = options?.durationMs ?? 2800;
  setTimeout(() => {
    dismissToast(id);
  }, duration);
}

export function dismissToast(id: string) {
  setToasts((prev) => prev.filter((t) => t.id !== id));
}

export const toastStore = {
  toasts,
  show: showToast,
  success: (title: string, description?: string) =>
    showToast(title, { description, variant: "success" }),
  error: (title: string, description?: string) =>
    showToast(title, { description, variant: "error", durationMs: 4200 }),
  info: (title: string, description?: string) =>
    showToast(title, { description, variant: "info" }),
  dismiss: dismissToast,
};
