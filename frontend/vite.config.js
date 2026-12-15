import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: { port: 5173 },
  // ethers + arbre de Merkle font un seul paquet d'environ 630 ko (207 ko compressé), acceptable ici.
  build: { chunkSizeWarningLimit: 800 },
});
