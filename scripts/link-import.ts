import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';

export function linkImportHandler(_options: { command?: string } = {}) {
  return (_req: IncomingMessage, res: ServerResponse): void => {
    res.writeHead(501, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'not implemented' }));
  };
}

export function linkImport(): Plugin {
  return { name: 'link-import', apply: 'serve' };
}
