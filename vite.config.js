import { defineConfig } from "vite";

export default defineConfig({
  base: "/midcreek-hero-2/",
  define: {
    __SHOOTOUT_ENABLED__: JSON.stringify(process.env.VITE_ENABLE_SHOOTOUT === "true"),
  },
  build: {
    sourcemap: false,
  },
});
