import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// 開発時は API と同時編集の WebSocket をサーバー（8080番）へ中継する
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/api": "http://localhost:8080",
      "/collab": { target: "ws://localhost:8080", ws: true },
    },
  },
});
