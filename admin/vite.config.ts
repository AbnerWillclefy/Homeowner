import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // shared/auth/ imports axios; resolve it from admin's own install, which CI and deploy use alone.
  resolve: { dedupe: ["axios"] },
  server: {
    port: 5174,
    // Fail instead of moving to another port: Compose's CORS setting allows only 5174.
    strictPort: true,
    // The token stylesheet is admin/src/tokens.css, admin's own (the PWA uses Bedrock's). ../shared is the sign-in code.
    fs: { allow: [".", "../shared"] },
  },
});
