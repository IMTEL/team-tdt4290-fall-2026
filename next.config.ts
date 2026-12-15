import type { NextConfig } from 'next';

import { normalizeBasePath } from './src/lib/basePath';
import { securityHeaders } from './src/lib/securityHeaders';

// Where the app is served: '/kfi' on iplvr.it.ntnu.no, the root otherwise. Read at build time,
// so the Docker image is built for one base path (see Dockerfile and docs/deployment.md).
const basePath = normalizeBasePath(process.env.NEXT_PUBLIC_BASE_PATH);

const nextConfig: NextConfig = {
  basePath: basePath || undefined,
  // A self-contained server (server.js) with only the files it needs, for the Docker image.
  output: 'standalone',
  // Every page and API route gets the security headers.
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default nextConfig;
