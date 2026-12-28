import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";
import { fileURLToPath } from "url";
import { dirname } from "path";
import { llmFriendly } from "./scripts/vite-plugin-llm";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/**
 * The home route is a lazy chunk, so the browser only discovered it after
 * main.js had downloaded and run. Naming it (and what it imports) in the HTML
 * lets everything the first screen needs download in one go.
 * scripts/generate-static.js drops these tags from the blog pages.
 */
const preloadHomeRoute = (): Plugin => ({
  name: "preload-home-route",
  apply: "build",
  transformIndexHtml: {
    order: "post",
    handler(html, { bundle }) {
      const chunks = Object.values(bundle ?? {}).filter(
        (c) => c.type === "chunk",
      );
      const home = chunks.find((c) =>
        c.facadeModuleId?.replace(/\\/g, "/").endsWith("/pages/HomePage.tsx"),
      );
      if (!home) return;
      const files = new Set<string>();
      const add = (fileName: string) => {
        if (files.has(fileName)) return;
        files.add(fileName);
        chunks.find((c) => c.fileName === fileName)?.imports.forEach(add);
      };
      add(home.fileName);
      return [...files]
        .filter((f) => !html.includes(f))
        .map((f) => ({
          tag: "link",
          attrs: {
            rel: "modulepreload",
            crossorigin: true,
            href: `/${f}`,
            "data-home-route": true,
          },
          injectTo: "head" as const,
        }));
    },
  },
});

export default defineConfig({
  base: "/",
  server: {
    port: 3000,
    host: "0.0.0.0",
  },

  plugins: [react(), tailwindcss(), llmFriendly(), preloadHomeRoute()],

  resolve: {
    alias: {
      "@": path.resolve(__dirname, "."),
    },
  },

  build: {
    sourcemap: false,
    // Vite 8 uses rolldown's built-in minifier — faster than terser with
    // equivalent output.  Console / debugger removal is handled via esbuild.
    cssMinify: true,
    rollupOptions: {
      treeshake: true, // use Vite's safe default; the previous moduleSideEffects:false was unsafe
      input: {
        main: "./index.html",
      },
      output: {
        manualChunks(id) {
          // React ecosystem → stable vendor chunk (changes rarely)
          if (
            id.includes("node_modules/react") ||
            id.includes("node_modules/react-dom") ||
            id.includes("node_modules/react-router")
          ) {
            return "react-vendor";
          }
          // PostHog analytics — already lazy-loaded in code, keep isolated
          if (id.includes("node_modules/posthog")) {
            return "posthog";
          }
          // Lucide icons
          if (id.includes("node_modules/lucide-react")) {
            return "icons";
          }
          // --- Mermaid sub-dependency isolation ---
          // These heavy transitive deps of mermaid were previously merged
          // into a single 654 kB chunk.  Splitting them keeps every chunk
          // under the 500 kB warning threshold.
          if (id.includes("node_modules/cytoscape")) {
            return "mermaid-cytoscape";
          }
          if (id.includes("node_modules/katex")) {
            return "mermaid-katex";
          }
          if (
            id.includes("node_modules/d3") ||
            id.includes("node_modules/d3-")
          ) {
            return "mermaid-d3";
          }
          if (
            id.includes("node_modules/dagre") ||
            id.includes("node_modules/elkjs")
          ) {
            return "mermaid-layout";
          }
        },
      },
    },
    // Mermaid's parser core (~662 kB) and cytoscape (~635 kB) are irreducible
    // lazy-loaded chunks. They only load when a blog post with diagrams is
    // viewed, so this warning limit is safe to raise.
    chunkSizeWarningLimit: 700,
    target: "esnext",
  },

  // Drop console & debugger statements (replaces terserOptions.compress)
  esbuild: {
    // @ts-expect-error - 'drop' is supported by esbuild but not typed in Vite's ESBuildOptions
    drop: ["console", "debugger"],
  },
});
