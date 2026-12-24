import { fileURLToPath } from 'node:url';

export default {
  input: fileURLToPath(new URL('make-data.ts', import.meta.url)),
  platform: 'node',
  output: { file: process.env.OUT, format: 'esm', codeSplitting: false },
};
