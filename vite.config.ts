import { defineConfig, type Plugin } from "vite";
import solid from "vite-plugin-solid";
import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";

const host = process.env.TAURI_DEV_HOST;
const solidCompatPath = fileURLToPath(new URL("./src/lib/solid-compat.ts", import.meta.url)).replace(
  /\\/g,
  "/"
);

/** 兼容尚未升级至 Solid 2 的图标包（如 lucide-solid 内部导入 splitProps） */
function lucideSolid2Compat(): Plugin {
  return {
    name: "lucide-solid-2-compat",
    enforce: "pre",
    transform(code, id) {
      if (!id.includes("lucide-solid")) return null;
      if (!code.includes("splitProps")) return null;
      const updated = code.replace(
        /import\s*\{([^}]*)\bsplitProps\b([^}]*)\}\s*from\s*["']solid-js["'];?/g,
        (_, before: string, after: string) => {
          const rest = `${before},${after}`
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
          const solidLine = rest.length > 0 ? `import { ${rest.join(", ")} } from "solid-js";\n` : "";
          return `${solidLine}import { splitProps } from "${solidCompatPath}";`;
        }
      );
      return updated !== code ? { code: updated, map: null } : null;
    },
  };
}

// https://vite.dev/config/
export default defineConfig(async () => ({
  plugins: [lucideSolid2Compat(), tailwindcss(), solid()],

  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "solid-js/web": "@solidjs/web",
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
