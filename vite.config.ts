import { defineConfig } from "vite";
export default defineConfig({
  server: {
    port: 5173,
    strictPort: true,
    watch: { ignored: ["**/.local/**", "**/.tools/**", "**/src-tauri/**"] },
    fs: {
      deny: ["**/.local/**", "**/.tools/**", "**/.git/**", "**/.env*", "**/*.pem", "**/*.key"],
    },
  },
});
