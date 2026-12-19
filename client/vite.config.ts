import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXCALIDRAW_FONTS_SRC = path.resolve(__dirname, "node_modules/@excalidraw/excalidraw/dist/prod/fonts");

function excalidrawAssetsPlugin(): Plugin {
  const mimeByExt: Record<string, string> = {
    ".woff2": "font/woff2",
    ".woff": "font/woff",
    ".ttf": "font/ttf",
    ".otf": "font/otf",
    ".css": "text/css; charset=utf-8",
  };
  return {
    name: "codeclass-excalidraw-assets",
    configureServer(server) {
      server.middlewares.use("/excalidraw-assets/fonts", (req, res, next) => {
        const rel = decodeURIComponent((req.url || "/").split("?")[0]).replace(/^\/+/, "");
        const target = path.resolve(EXCALIDRAW_FONTS_SRC, rel);
        if (!target.startsWith(EXCALIDRAW_FONTS_SRC + path.sep) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) {
          next();
          return;
        }
        const ext = path.extname(target).toLowerCase();
        res.setHeader("Content-Type", mimeByExt[ext] || "application/octet-stream");
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        fs.createReadStream(target).pipe(res);
      });
    },
    closeBundle() {
      const dest = path.resolve(__dirname, "dist/excalidraw-assets/fonts");
      if (fs.existsSync(EXCALIDRAW_FONTS_SRC)) {
        fs.mkdirSync(dest, { recursive: true });
        fs.cpSync(EXCALIDRAW_FONTS_SRC, dest, { recursive: true });
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), excalidrawAssetsPlugin()],
  define: {
    "process.env.IS_PREACT": JSON.stringify("false"),
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          const n = id.replace(/\\/g, "/");
          if (n.includes("vite/preload-helper") || n.includes("commonjsHelpers")) return "vendor-react";
          if (!n.includes("/node_modules/")) return;
          if (/\/node_modules\/(react|react-dom|scheduler|use-sync-external-store|react-is|react-router|react-router-dom)\//.test(n)) {
            return "vendor-react";
          }
          if (n.includes("/@floating-ui/") || n.includes("/@base-ui/")) return "vendor-ui";
          if (n.includes("/framer-motion/")) return "vendor-motion";
          if (n.includes("/lucide-react/")) return "vendor-icons";
          if (n.includes("/node_modules/three/")) return "vendor-three";
          if (n.includes("/@monaco-editor/") || n.includes("/monaco-editor/")) return "vendor-monaco";
          if (n.includes("/@excalidraw/mermaid-to-excalidraw/") || n.includes("/mermaid/")) return "vendor-mermaid";
          if (n.includes("/@excalidraw/")) return "vendor-excalidraw";
          if (n.includes("/katex/")) return "vendor-katex";
          if (
            n.includes("/react-markdown/") ||
            n.includes("/react-syntax-highlighter/") ||
            n.includes("/refractor/") ||
            n.includes("/prismjs/") ||
            n.includes("/remark-") ||
            n.includes("/rehype-") ||
            n.includes("/unified/") ||
            n.includes("/micromark") ||
            n.includes("/mdast-") ||
            n.includes("/hast-")
          ) {
            return "vendor-markdown";
          }
          if (n.includes("/@tanstack/") || n.includes("/axios/") || n.includes("/centrifuge/")) {
            return "vendor-data";
          }
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://localhost:3001",
        changeOrigin: true,
      },
      "/uploads": {
        target: "http://localhost:3001",
        changeOrigin: true,
      },
      "/ws": {
        target: "http://localhost:3001",
        ws: true,
        changeOrigin: true,
      },
      "/meet": {
        target: "http://localhost:5000",
        ws: true,
        changeOrigin: true,
      },
      "/connection/websocket": {
        target: "http://localhost:8000",
        ws: true,
        changeOrigin: true,
      },
    },
  },
});
