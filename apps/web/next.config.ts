import type { NextConfig } from "next";

// Told to search engines on every answer that must stay out of search results.
const NOINDEX = [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }];

const nextConfig: NextConfig = {
  transpilePackages: ['shared-core'],
  typescript: {
    ignoreBuildErrors: true,
  },
  // PostHog's API paths end in a slash (/e/, /flags/). Without this, Next
  // answers each one with a 308 before the /relay rewrite below forwards it.
  skipTrailingSlashRedirect: true,
  // Build optimizations
  compiler: {
    removeConsole: process.env.NODE_ENV === 'production',
  },
  async headers() {
    const isDev = process.env.NODE_ENV !== 'production';

    // Report-only for now: the browser logs what this policy would block and
    // blocks nothing. It already allows no outside script host, no plugins and
    // no <base> rewrite. Inline scripts stay allowed because Next's App Router
    // emits them and there is no middleware to add nonces; that, and narrowing
    // the https: sources to the hosts the reports show, are the steps before
    // switching it to an enforced Content-Security-Policy.
    const cspReportOnly = [
      "default-src 'self'",
      `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
      "style-src 'self' 'unsafe-inline'",
      // Photos come from the CDN, map tiles and avatars from many hosts.
      "img-src 'self' data: blob: https:",
      "font-src 'self' data:",
      "connect-src 'self' https: wss:",
      // Maplibre runs its workers from blob: URLs.
      "worker-src 'self' blob:",
      // Silent sign-in iframe (Auth0) and video embeds.
      "frame-src 'self' https:",
      "media-src 'self' https: blob:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self' https:",
    ].join('; ');

    return [
      // Every response: no MIME sniffing, and no full URLs (which can carry
      // project and record ids) in the Referer sent to other sites.
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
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
          { key: 'Content-Security-Policy-Report-Only', value: cspReportOnly },
        ],
      },
      {
        source: '/embed.js',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=3600' }],
      },
      // Search engines may index the live site only. Decided by the address a
      // request came in on, because the build does not know where it will run:
      // Heroku config vars are not there during `docker build`, and the old
      // APP_ENV check kept the live site out of search as well. Keep the host
      // in step with src/lib/searchIndexing.ts.
      {
        source: '/(.*)',
        missing: [{ type: 'host' as const, value: 'dash\\.treemapper\\.app' }],
        headers: NOINDEX,
      },
      // An invite link lets whoever opens it join a project, so one that was
      // posted somewhere public must not turn up in search results.
      ...['project-invite', 'project-link'].map((key) => ({
        source: '/(.*)',
        has: [{ type: 'query' as const, key }],
        headers: NOINDEX,
      })),
      // Screens behind sign-in. A crawler only ever gets a loading page there.
      {
        source:
          '/:area(project|workspace|dashboard|onboard|create-project|profile|redirecting|preview)/:path*',
        headers: NOINDEX,
      },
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
      // PostHog, through our own origin so ad blockers that drop
      // *.posthog.com still let events through (src/lib/analytics/client.ts).
      // EU region. The two asset rules must come before the catch-all.
      {
        source: '/relay/static/:path*',
        destination: 'https://eu-assets.i.posthog.com/static/:path*',
      },
      {
        source: '/relay/array/:path*',
        destination: 'https://eu-assets.i.posthog.com/array/:path*',
      },
      {
        source: '/relay/:path*',
        destination: 'https://eu.i.posthog.com/:path*',
      },
      // A /docs rewrite to 127.0.0.1:3002 used to sit here. Nothing serves
      // docs on the dyno and nothing links to /docs, so it could only ever
      // reach whatever else happened to bind that port. Docs live at
      // docs.treemapper.app.
    ]
  }
};

export default nextConfig;