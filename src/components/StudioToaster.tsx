import { For, Show } from "solid-js";
import { CheckCircle2, AlertCircle, Info, X } from "@lucide/solid";
import { toastStore } from "@/lib/toast";

export function StudioToaster() {
  return (
    <div class="pointer-events-none fixed bottom-5 right-5 z-[120] flex flex-col gap-2.5 max-w-sm w-full px-4 sm:px-0">
      <For each={toastStore.toasts()}>
        {(item) => (
          <div class="pointer-events-auto studio-toast-enter studio-glass flex items-start gap-3 rounded-2xl border px-4 py-3 shadow-xl">
            <div class="mt-0.5 shrink-0">
              <Show when={item.variant === "success"}>
                <CheckCircle2 class="h-4 w-4 text-emerald-500" />
              </Show>
              <Show when={item.variant === "error"}>
                <AlertCircle class="h-4 w-4 text-destructive" />
              </Show>
              <Show when={item.variant === "info"}>
                <Info class="h-4 w-4 text-primary" />
              </Show>
            </div>
            <div class="min-w-0 flex-1">
              <div class="text-sm font-medium text-foreground">{item.title}</div>
              <Show when={item.description}>
                <div class="text-xs text-muted-foreground mt-0.5">{item.description}</div>
              </Show>
            </div>
            <button
              type="button"
              class="text-muted-foreground hover:text-foreground transition-colors"
              onClick={() => toastStore.dismiss(item.id)}
            >
              <X class="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </For>
    </div>
  );
}
