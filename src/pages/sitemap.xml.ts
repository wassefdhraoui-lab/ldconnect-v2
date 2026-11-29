import type { APIRoute } from 'astro';
import { site } from '../config/site';
import { services } from '../config/services';

const paths = ['/', ...services.map((s) => `/${s.slug}`), '/entreprise', '/contact', '/mentions-legales', '/confidentialite'];

export const GET: APIRoute = () => {
  // Without a confirmed domain there is nothing to list.
  const urls = site.indexable
    ? paths.map((p) => `  <url><loc>${new URL(p, site.url!).toString()}</loc></url>`).join('\n')
    : '';
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
