import { defineConfig } from "vite";

/** Deployed under nginx at http://192.168.68.58/santa/ */
export default defineConfig({
  base: "/santa/",
  server: {
    host: "127.0.0.1",
    port: 5173,
  },
  preview: {
    host: "127.0.0.1",
    port: 4173,
  },
});
