import { onMount } from "@/lib/solid-compat";
import { createSignal } from "solid-js";
import { makePersisted } from "@solid-primitives/storage";

export type Theme = "light" | "dark" | "auto";

const [globalTheme, setGlobalTheme] = makePersisted(
  createSignal<Theme>("auto"),
  { name: "theme" }
);

const [globalResolvedTheme, setGlobalResolvedTheme] = createSignal<"light" | "dark">("light");

function computeActualTheme(t: Theme): "light" | "dark" {
  if (t === "auto") {
    if (typeof window !== "undefined" && window.matchMedia) {
      return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }
    return "light";
  }
  return t;
}

function applyTheme(newTheme: Theme) {
  const actualTheme = computeActualTheme(newTheme);
  setGlobalResolvedTheme(actualTheme);
  if (typeof document !== "undefined") {
    const root = document.documentElement;
    if (actualTheme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }
}

export function useTheme() {
  const updateTheme = (newTheme: Theme) => {
    setGlobalTheme(newTheme);
    applyTheme(newTheme);
  };

  onMount(() => {
    applyTheme(globalTheme());

    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const handleChange = () => {
      if (globalTheme() === "auto") {
        applyTheme("auto");
      }
    };

    mediaQuery.addEventListener("change", handleChange);
    return () => {
      mediaQuery.removeEventListener("change", handleChange);
    };
  });

  return {
    theme: globalTheme,
    resolvedTheme: globalResolvedTheme,
    setTheme: updateTheme,
  };
}
