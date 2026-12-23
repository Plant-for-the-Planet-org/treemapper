import { BlockList, isIP } from 'node:net';

// Resolves the client IP for rate limiting without trusting anything the
// client can write.
//
// The request reaches Nest as: client -> (Cloudflare) -> Heroku router ->
// Next rewrite -> Nest. Each proxy *appends* to x-forwarded-for, so the left
// end of that header is whatever the client sent and the right end is what
// our own infrastructure saw. Reading the first entry (the old behaviour) let
// any caller pick a fresh IP per request and skip every per-IP limit.
//
// cf-connecting-ip is only as good as the hop that set it. A request sent
// straight to the *.herokuapp.com address can carry a forged one, so it is
// trusted only when the request provably came through Cloudflare: either the
// origin secret is configured (main.ts then rejects anything without it), or
// the hop that handed the request to Heroku is a Cloudflare address.

// Cloudflare's published edge ranges (https://www.cloudflare.com/ips/).
// They change rarely; a missing range only means falling back to the edge IP,
// which is stricter, never looser.
const CLOUDFLARE_V4 = [
  '173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22',
  '141.101.64.0/18', '108.162.192.0/18', '190.93.240.0/20', '188.114.96.0/20',
  '197.234.240.0/22', '198.41.128.0/17', '162.158.0.0/15', '104.16.0.0/13',
  '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22',
];
const CLOUDFLARE_V6 = [
  '2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32',
  '2405:8100::/32', '2a06:98c0::/29', '2c0f:f248::/32',
];

// Internal hops (Heroku router, the Next proxy on localhost) to skip over.
const PRIVATE_V4 = [
  '10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '127.0.0.0/8',
  '169.254.0.0/16', '100.64.0.0/10', '0.0.0.0/8',
];
const PRIVATE_V6 = ['::1/128', 'fc00::/7', 'fe80::/10', '::/128'];

const buildList = (v4: string[], v6: string[]) => {
  const list = new BlockList();
  for (const cidr of v4) {
    const [net, bits] = cidr.split('/');
    list.addSubnet(net, Number(bits), 'ipv4');
  }
  for (const cidr of v6) {
    const [net, bits] = cidr.split('/');
    list.addSubnet(net, Number(bits), 'ipv6');
  }
  return list;
};

const cloudflare = buildList(CLOUDFLARE_V4, CLOUDFLARE_V6);
const internal = buildList(PRIVATE_V4, PRIVATE_V6);

const normalize = (raw: string | undefined): string | null => {
  if (!raw) return null;
  let ip = raw.trim();
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  const family = isIP(ip);
  return family ? ip : null;
};

const familyOf = (ip: string) => (isIP(ip) === 6 ? 'ipv6' : 'ipv4');
const isInternal = (ip: string) => internal.check(ip, familyOf(ip));
const isCloudflare = (ip: string) => cloudflare.check(ip, familyOf(ip));

const headerValue = (value: unknown): string | undefined =>
  Array.isArray(value) ? value.join(',') : typeof value === 'string' ? value : undefined;

// True for a call made by a process on this same machine, which on Heroku is
// only the Next server rendering a page. Anything a visitor sends, even through
// the Next rewrite, has passed at least one proxy and carries x-forwarded-for,
// and the API's own port is not reachable from outside the dyno.
export function isInternalCall(request: any): boolean {
  if (headerValue(request.headers?.['x-forwarded-for'])) return false;
  const ip = normalize(request.socket?.remoteAddress ?? request.ip);
  return ip === '127.0.0.1' || ip === '::1';
}

export function resolveClientIp(request: any): string {
  const socketIp = normalize(request.ip ?? request.socket?.remoteAddress);
  const chain = (headerValue(request.headers?.['x-forwarded-for']) ?? '')
    .split(',')
    .map((part) => normalize(part))
    .filter((ip): ip is string => !!ip);
  if (socketIp) chain.push(socketIp);

  // Walk from the right past our own internal hops. The first public address
  // is the one that connected to Heroku: the real client, or a Cloudflare edge.
  let nearestPublic: string | null = null;
  for (let i = chain.length - 1; i >= 0; i--) {
    if (!isInternal(chain[i])) {
      nearestPublic = chain[i];
      break;
    }
  }

  const viaCloudflare =
    !!process.env.CLOUDFLARE_ORIGIN_SECRET || (nearestPublic !== null && isCloudflare(nearestPublic));
  if (viaCloudflare) {
    const cf = normalize(headerValue(request.headers?.['cf-connecting-ip'])?.split(',')[0]);
    if (cf) return cf;
  }

  return nearestPublic ?? socketIp ?? 'unknown';
}
