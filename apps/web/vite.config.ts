import { readFile, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, join } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const proxy = { '/api': 'http://127.0.0.1:8787' };

function pdfjsAssets(): Plugin {
  const require = createRequire(import.meta.url);
  const root = dirname(require.resolve('pdfjs-dist/package.json'));
  const files = new Map<string, string>();
  for (const dir of ['wasm', 'standard_fonts', 'cmaps', 'iccs']) {
    for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
      if (entry.isFile()) {
        files.set(`pdfjs/${dir}/${entry.name}`, join(root, dir, entry.name));
      }
    }
  }

  const contentTypes: Record<string, string> = {
    '.wasm': 'application/wasm',
    '.js': 'text/javascript',
    '.mjs': 'text/javascript',
    '.pfb': 'application/x-font-type1',
    '.ttf': 'font/ttf',
    '.bcmap': 'application/octet-stream',
    '.icc': 'application/vnd.iccprofile',
  };

  return {
    name: 'pdfjs-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = req.url?.split('?', 1)[0];
        if (!path?.startsWith('/pdfjs/')) return next();
        if (req.method !== 'GET') {
          res.writeHead(405, { Allow: 'GET' }).end();
          return;
        }

        // Only exact file paths from the package are served.
        const file = files.get(path.slice(1));
        if (!file) {
          res.writeHead(404).end();
          return;
        }

        readFile(file, (error, source) => {
          if (error) return next(error);
          res.setHeader(
            'Content-Type',
            contentTypes[extname(file)] ?? 'application/octet-stream',
          );
          res.end(source);
        });
      });
    },
    generateBundle() {
      for (const [fileName, file] of files) {
        this.emitFile({ type: 'asset', fileName, source: readFileSync(file) });
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), pdfjsAssets()],
  server: { proxy },
  preview: { proxy },
});
