import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

/**
 * Adds <link rel="preload"> for the basic Latin font files (see client/src/fonts.css), so a phone starts fetching them with
 * the stylesheet instead of only after the CSS has been downloaded and parsed. Only the two files almost every page needs.
 */
function preloadFonts(): Plugin {
  const wanted = [/montserrat-latin-wght-normal.*\.woff2$/, /space-grotesk-latin-wght-normal.*\.woff2$/];
  return {
    name: "realevr-preload-fonts",
    apply: "build",
    transformIndexHtml(_html, ctx) {
      const files = Object.keys(ctx.bundle ?? {}).filter((f) => wanted.some((re) => re.test(f)));
      return files.map((file) => ({
        tag: "link",
        attrs: { rel: "preload", href: `/${file}`, as: "font", type: "font/woff2", crossorigin: "" },
        injectTo: "head" as const,
      }));
    },
  };
}

/**
 * Libraries every page uses go in their own files. They change far less often than the site's own code, so after a
 * deploy a returning visitor's phone keeps them from its cache and downloads only the small files that changed.
 */
const VENDOR_CHUNKS: Record<string, string[]> = {
  "vendor-react": ["react", "react-dom", "react-dom/client", "scheduler", "wouter", "@tanstack/react-query"],
  "vendor-motion": ["framer-motion"],
};

export default defineConfig({
  plugins: [react(), preloadFonts()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "client", "src"),
      "@shared": path.resolve(import.meta.dirname, "shared"),
      "@assets": path.resolve(import.meta.dirname, "attached_assets"),
    },
  },
  root: path.resolve(import.meta.dirname, "client"),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
    // Pictures and fonts under 4 KB are inlined; anything larger stays a separate, cacheable file.
    assetsInlineLimit: 4096,
    rollupOptions: {
      output: {
        manualChunks: VENDOR_CHUNKS,
      },
    },
  },
});
