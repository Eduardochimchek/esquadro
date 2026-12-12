/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// Política de segurança de conteúdo (CSP): só roda script do próprio site e só conversa com
// BrasilAPI (CEP e CNPJ) e Banco Central (índices de reajuste). Entra só no build.
// GitHub Pages não aceita cabeçalho HTTP próprio; por isso vai como <meta>.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self' https://brasilapi.com.br https://api.bcb.gov.br",
  "frame-src 'self' blob:",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

function politicaDeSeguranca(): Plugin {
  return {
    name: 'esquadro-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`);
    },
  };
}

// base relativa: o mesmo build funciona em localhost e em qualquer subpasta (GitHub Pages).
export default defineConfig({
  base: './',
  plugins: [react(), politicaDeSeguranca()],
  server: { port: 5174, host: true },
  preview: { port: 4174 },
  build: { target: 'es2022', sourcemap: false, chunkSizeWarningLimit: 900 },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
