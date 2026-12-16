import { fileURLToPath } from 'node:url';

export default {
  output: 'standalone',
  outputFileTracingRoot: fileURLToPath(new URL('../../', import.meta.url)),
  serverExternalPackages: ['better-sqlite3'],
  transpilePackages: ['model-radar'],
  poweredByHeader: false,
};
