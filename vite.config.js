import { defineConfig } from "vite";

const shootout = process.env.VITE_ENABLE_SHOOTOUT === "true";

export default defineConfig({
  root: shootout ? "." : "game",
  base: "/midcreek-hero-2/",
  define: {
    __TECHNICIAN__: JSON.stringify(process.env.OWNER_TECHNICIAN === "1"),
    __SHOOTOUT_ENABLED__: JSON.stringify(shootout),
  },
  build: {
    outDir: shootout ? "dist" : "../dist",
    emptyOutDir: true,
    sourcemap: false,
  },
});
