/// <reference types="vitest/config" />
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// Política de segurança de conteúdo (CSP): só roda script do próprio site e só conversa com
// BrasilAPI (CEP e CNPJ), Banco Central (índices de reajuste) e, na versão online, com o servidor
// dela (VITE_SUPABASE_URL). Entra só no build.
// GitHub Pages não aceita cabeçalho HTTP próprio; por isso vai como <meta>.
const politica = (nuvem: string) => [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self' https://brasilapi.com.br https://api.bcb.gov.br${nuvem && ` ${nuvem}`}`,
  "frame-src 'self' blob:",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

function politicaDeSeguranca(nuvem: string): Plugin {
  return {
    name: 'esquadro-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${politica(nuvem)}" />`);
    },
  };
}

// base relativa: o mesmo build funciona em localhost e em qualquer subpasta (GitHub Pages).
// `--mode online` monta a versão com login e servidor (docs/ONLINE.md) em dist-online.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), politicaDeSeguranca(loadEnv(mode, '.', 'VITE_').VITE_SUPABASE_URL ?? '')],
  server: { port: 5174, host: true },
  preview: { port: 4174 },
  build: { outDir: mode === 'online' ? 'dist-online' : 'dist', target: 'es2022', sourcemap: false, chunkSizeWarningLimit: 900 },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
}));
