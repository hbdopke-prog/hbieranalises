import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";

// grava /version.json com o APP_VERSION do App.jsx; o app consulta esse arquivo para se atualizar sozinho
function versaoJson() {
  return {
    name: "hbier-version-json",
    generateBundle() {
      const m = readFileSync(new URL("./src/App.jsx", import.meta.url), "utf8").match(/const APP_VERSION = "([^"]+)"/);
      this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify({ versao: m ? m[1] : "" }) });
    },
  };
}

export default defineConfig({
  plugins: [react(), versaoJson()],
  build: {
    rollupOptions: {
      output: {
        // separa bibliotecas pesadas: o navegador guarda em cache e não rebaixa a cada versão do app
        manualChunks: {
          react: ["react", "react-dom"],
          recharts: ["recharts"],
          icons: ["lucide-react"],
        },
      },
    },
  },
});
