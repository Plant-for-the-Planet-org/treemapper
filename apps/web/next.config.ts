import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ['shared-core'],
  typescript: {
    ignoreBuildErrors: true,
  },
  experimental: {
    // The /api/server rewrite below copies each request body and, past this
    // size, forwards only the first part (Next's default is 10 MB). Satellite
    // Count uploads a captured image that can be larger, and a cut-off upload
    // fails as a broken multipart body, not as "too large". Keep in step with
    // the multipart bodyLimit in apps/server/src/main.ts.
    proxyClientMaxBodySize: 45 * 1024 * 1024,
  },
  // Build optimizations
  compiler: {
    removeConsole: process.env.NODE_ENV === 'production',
  },
  async headers() {
    const isProduction = process.env.APP_ENV === 'production';
    return [
      {
        source: '/.well-known/apple-app-site-association',
        headers: [{ key: 'Content-Type', value: 'application/json' }],
      },
      {
        source: '/.well-known/assetlinks.json',
        headers: [{ key: 'Content-Type', value: 'application/json' }],
      },
      // The embeddable widget is the one path any site may frame. Stated
      // outright rather than left to the absence of a header, so a later
      // app-wide frame-ancestors rule cannot quietly break every widget.
      {
        source: '/embed/:path*',
        headers: [{ key: 'Content-Security-Policy', value: 'frame-ancestors *' }],
      },
      // Every other page refuses to be framed by another site, so a signed-in
      // dashboard cannot be loaded in a hidden iframe and clicked through
      // (clickjacking). 'self' keeps same-origin frames working: the silent
      // auth iframe and the embed preview in Impact Page settings.
      {
        source: '/((?!embed/).*)',
        headers: [
          { key: 'Content-Security-Policy', value: "frame-ancestors 'self'" },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        ],
      },
      {
        source: '/embed.js',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=3600' }],
      },
      ...(!isProduction
        ? [{ source: '/(.*)', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] }]
        : []),
    ];
  },
  async rewrites() {
    const useRemoteApi = process.env.NEXT_PUBLIC_BACKEND_API === 'true';
    const apiDestination = useRemoteApi 
      ? 'https://dev.treemapper.app/api/server/:path*'
      : `http://127.0.0.1:${process.env.SERVER_PORT || 3001}/api/:path*`;
    
    return [
      {
        source: '/api/server/:path*',
        destination: apiDestination
      },
      {
        source: '/docs/:path*',
        destination: `http://127.0.0.1:${process.env.DOCS_PORT || 3002}/docs/:path*`
      }
    ]
  }
};

export default nextConfig;