import { defineConfig } from "vite";
import solid from "@solidjs/vite-plugin";
import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";

const host = process.env.TAURI_DEV_HOST;

export default defineConfig(async () => ({
  plugins: [tailwindcss(), solid()],

  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "solid-js/web": "@solidjs/web",
    },
  },

  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: [
            // 模型适配器和 Zod 分别缓存，AI SDK 核心与请求工具由打包器共同分配，避免循环引用。
            { name: "ai-openai", test: /node_modules[\\/]@ai-sdk[\\/]openai[\\/]/ },
            { name: "ai-google", test: /node_modules[\\/]@ai-sdk[\\/]google[\\/]/ },
            { name: "ai-anthropic", test: /node_modules[\\/]@ai-sdk[\\/]anthropic[\\/]/ },
            { name: "zod", test: /node_modules[\\/]zod[\\/]/ },
          ],
        },
      },
    },
  },

  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },
}));
