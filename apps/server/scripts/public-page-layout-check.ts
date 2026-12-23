/**
 * Read-only checks for public-page layouts: request validation (with the same
 * options as the app's global ValidationPipe) and the stored-value sanitizer,
 * for columns, block styles and the free-content blocks. Writes nothing.
 *
 *   npx ts-node --transpile-only scripts/public-page-layout-check.ts
 */
import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PublicPageSettingsDto } from '../src/public-page/dto/public-page-settings.dto';
import {
  PUBLIC_PAGE_MAX_BLOCKS,
  flattenPublicPageBlocks,
  isPublicPageVideoUrl,
  safePublicPageHref,
  sanitizePublicPageBlocks,
} from '../src/public-page/public-page.types';

let failures = 0;
const check = (label: string, ok: boolean) => {
  if (!ok) failures += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
};

const IMG = '1794070425949-pnghz4.jpg';

/** Same options as `ValidationPipe` in main.ts. */
async function errors(layout: unknown[]): Promise<number> {
  const dto = plainToInstance(PublicPageSettingsDto, { layouts: { story: layout } });
  const found = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
  return found.length;
}

/** What the web editor sends for a page using every new feature. */
const RICH_LAYOUT = [
  { id: 'hero', key: 'hero-0', variant: 'cover' },
  {
    id: 'columns',
    key: 'columns-1',
    content: { ratio: '2-1', gap: 40, valign: 'center' },
    style: { background: '#0d1f16', text: '#ffffff', boxed: true, radius: 20, shadow: 'md', paddingTop: 48 },
    columns: [
      [{ id: 'richText', key: 'richText-1', variant: 'large', content: { body: '**Bold** and [a link](https://example.org)' } }],
      [
        { id: 'stat', key: 'stat-1', content: { metric: 'survival', hint: 'Last checked in May' } },
        { id: 'photos', key: 'photos-1', content: { photos: [{ folder: 'project', image: IMG }] } },
      ],
    ],
  },
  { id: 'heading', key: 'heading-1', content: { heading: 'Our work', level: 2 }, style: { align: 'center', anchor: 'work' } },
  { id: 'button', key: 'button-1', variant: 'outline', content: { label: 'Donate', url: '#donate' } },
  { id: 'quote', key: 'quote-1', variant: 'card', content: { body: 'Words', cite: 'A name' } },
  { id: 'divider', key: 'divider-1', variant: 'leaf' },
  { id: 'spacer', key: 'spacer-1', content: { size: 64 } },
  { id: 'video', key: 'video-1', content: { url: 'https://youtu.be/dQw4w9WgXcQ', caption: 'A film' } },
  { id: 'gallery', key: 'gallery-1', variant: 'mosaic', content: { items: [{ key: 'a', image: IMG, title: 'A photo' }] } },
  { id: 'imageText', key: 'imageText-1', variant: 'right', content: { image: IMG, heading: 'H', body: 'B', label: 'Go', url: 'https://example.org' } },
  { id: 'customStat', key: 'customStat-1', content: { value: '85%', label: 'Survival' } },
  { id: 'faq', key: 'faq-1', variant: 'cards', content: { heading: 'Q', items: [{ key: 'q1', title: 'Why?', body: 'Because.' }] } },
  { id: 'logos', key: 'logos-1', content: { items: [{ key: 'l1', image: IMG, title: 'Partner', url: 'https://partner.org' }] } },
  {
    id: 'contact',
    key: 'contact-1',
    variant: 'band',
    content: { heading: 'Talk to us', email: 'team@example.org', phone: '+49 89 123', label: 'Give', url: 'https://give.org' },
    style: { anchor: 'donate', hideOn: 'mobile', scale: 110, backgroundImage: IMG, overlay: 40 },
  },
  { id: 'footer', key: 'footer-0' },
];

async function main() {
  // 1. Request validation.
  check('DTO accepts a layout using every new feature', (await errors(RICH_LAYOUT)) === 0);
  check('DTO still accepts an original-only layout', (await errors([{ id: 'text', key: 't', content: { heading: 'H' } }])) === 0);
  check('DTO refuses an unknown block id', (await errors([{ id: 'iframe', key: 'x' }])) > 0);
  check('DTO refuses an unknown content field', (await errors([{ id: 'heading', key: 'h', content: { html: '<b>' } }])) > 0);
  check('DTO refuses an unknown style field', (await errors([{ id: 'heading', key: 'h', style: { css: 'x' } }])) > 0);
  check('DTO refuses a non-hex colour', (await errors([{ id: 'heading', key: 'h', style: { background: 'red;}body{x' } }])) > 0);
  check('DTO refuses padding above its limit', (await errors([{ id: 'heading', key: 'h', style: { paddingTop: 9999 } }])) > 0);
  check('DTO refuses a URL as a background image', (await errors([{ id: 'heading', key: 'h', style: { backgroundImage: 'https://evil.example/x.jpg' } }])) > 0);
  check('DTO refuses a URL as a gallery image', (await errors([{ id: 'gallery', key: 'g', content: { items: [{ key: 'a', image: 'https://evil.example/x.jpg' }] } }])) > 0);
  check('DTO refuses a bad anchor', (await errors([{ id: 'heading', key: 'h', style: { anchor: 'Not Valid' } }])) > 0);
  check('DTO refuses an unknown field inside a column', (await errors([{ id: 'columns', key: 'c', columns: [[{ id: 'heading', key: 'h', evil: 1 }]] }])) > 0);
  check('DTO refuses columns nested in a column', (await errors([{ id: 'columns', key: 'c', columns: [[{ id: 'columns', key: 'c2', columns: [[]] }]] }])) > 0);
  check('DTO refuses more than four columns', (await errors([{ id: 'columns', key: 'c', columns: [[], [], [], [], []] }])) > 0);
  check('DTO refuses columns that are not lists', (await errors([{ id: 'columns', key: 'c', columns: [{ id: 'heading', key: 'h' }] }])) > 0);
  check('DTO accepts a half-typed link (the sanitizer drops it)', (await errors([{ id: 'button', key: 'b', content: { label: 'Go', url: 'www.exa' } }])) === 0);

  // 2. Stored values.
  const clean = sanitizePublicPageBlocks(RICH_LAYOUT);
  check('sanitizer keeps every block of the rich layout', flattenPublicPageBlocks(clean).length === 18);
  check('sanitizer is stable on its own output', JSON.stringify(sanitizePublicPageBlocks(clean)) === JSON.stringify(clean));
  const section = clean.find((block) => block.id === 'columns');
  check('sanitizer keeps columns and their children', section?.columns?.[1]?.length === 2);
  check('sanitizer keeps a block style', section?.style?.background === '#0d1f16' && section?.style?.boxed === true);
  check('photo picks inside a column are findable', flattenPublicPageBlocks(clean).some((b) => b.content?.photos?.length === 1));

  const hostile = sanitizePublicPageBlocks([
    {
      id: 'columns',
      key: 'c',
      content: { ratio: '1-1' },
      columns: [
        [{ id: 'columns', key: 'c2' }, { id: 'footer', key: 'f' }, { id: 'heading', key: 'c', content: { heading: 'dup key' } }],
        [{ id: 'heading', key: 'h', surface: 'detail' }],
        [{ id: 'heading', key: 'extra-column' }],
      ],
    },
    {
      id: 'button',
      key: 'b',
      content: { label: 'x', url: 'javascript:alert(1)', email: 'not an email', phone: '<script>' },
      style: { background: 'url(x)', paddingTop: 9999, scale: 100, width: 'normal', overlay: 50, anchor: 'Bad Anchor' },
    },
    { id: 'logos', key: 'l', content: { items: [{ key: 'a', image: 'https://evil.example/x.jpg', url: 'data:text/html,x' }] } },
  ]);
  const hostileSection = hostile[0];
  check('sanitizer drops root-only blocks inside a column', !hostileSection.columns?.[0].some((b) => b.id === 'columns' || b.id === 'footer'));
  check('sanitizer re-keys a repeated key across columns', new Set(flattenPublicPageBlocks(hostile).map((b) => b.key)).size === flattenPublicPageBlocks(hostile).length);
  check('sanitizer drops surface inside a column', hostileSection.columns?.[1][0].surface === undefined);
  check('sanitizer drops columns beyond the ratio', hostileSection.columns?.length === 2);
  check('sanitizer drops an unsafe link', hostile[1].content?.url === undefined);
  check('sanitizer drops a bad email and phone', !hostile[1].content?.email && !hostile[1].content?.phone);
  check('sanitizer clamps padding and drops bad style values', JSON.stringify(hostile[1].style) === JSON.stringify({ paddingTop: 240 }));
  check('sanitizer drops a list entry with only unsafe values', hostile[2].content === undefined);

  const many = Array.from({ length: 120 }, (_, i) => ({ id: 'spacer', key: `s-${i}` }));
  check(`sanitizer caps a page at ${PUBLIC_PAGE_MAX_BLOCKS} blocks`, sanitizePublicPageBlocks(many).length === PUBLIC_PAGE_MAX_BLOCKS);

  // 3. Link and video rules.
  check('safe link: https', safePublicPageHref('https://example.org') === 'https://example.org/');
  check('safe link: anchor, mailto, tel', ['#x', 'mailto:a@b.org', 'tel:+49 1'].every((v) => safePublicPageHref(v) === v));
  check('unsafe link: javascript and data', safePublicPageHref('javascript:alert(1)') === null && safePublicPageHref('data:text/html,x') === null);
  check('video: YouTube and Vimeo accepted', isPublicPageVideoUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ') && isPublicPageVideoUrl('https://vimeo.com/76979871'));
  check('video: other hosts refused', !isPublicPageVideoUrl('https://evil.example/watch?v=dQw4w9WgXcQ'));

  console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
}

void main();
