// scripts/seed-gout-infographic.mjs
// Usage:
// POKEMON_CLOUD_SECRET="..." node scripts/seed-gout-infographic.mjs ./data/seed_gout_5_chapter.html

import crypto from 'node:crypto';
import fs from 'node:fs';

const htmlPath = process.argv[2] || './data/seed_gout_5_chapter.html';
const secret = process.env.POKEMON_CLOUD_SECRET;
if (!secret) {
  console.error('Missing POKEMON_CLOUD_SECRET env var');
  process.exit(1);
}

const htmlContent = fs.readFileSync(htmlPath, 'utf8');

const ownerUuid = crypto.randomUUID();
const expiresMs13 = String(Date.now() + 5 * 60 * 1000);
const nonceUuid = crypto.randomUUID();
const unsigned = `${ownerUuid}.${expiresMs13}.${nonceUuid}`;
const sig = crypto
  .createHmac('sha256', Buffer.from(secret, 'utf8'))
  .update(`session:${unsigned}`, 'utf8')
  .digest('base64')
  .replace(/\+/g, '-')
  .replace(/\//g, '_')
  .replace(/=+$/g, '');

const token = `${unsigned}.${sig}`;

const res = await fetch('https://vaeobhcaqhzjedlqcidy.supabase.co/functions/v1/infographic-api', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    apikey: 'sb_publishable_ink1y0gIqA5Dp52Yr73O1w_mZobP3iR',
  },
  body: JSON.stringify({
    action: 'save',
    auth: { username: 'admin', token },
    data: {
      slug: 'gout-hyperuricemia-management',
      title: 'Gout & Hyperuricemia Management (5-Chapter Clinical Reference)',
      subtitle: 'พยาธิสรีรวิทยาผลึก MSU เภสัชวิทยา Colchicine/XOI/Uricosuric และแนวทางการรักษาตาม Thai Gout Guideline 2569',
      top_tag: 'CC',
      bank: 'CC',
      track: 'Clinic',
      topic: '1. Musculoskeletal',
      subtopic: '1.4 Gout',
      cover_image_url: './images/infographics/gout-uric-moa.webp',
      tags: ['Gout', 'Hyperuricemia', 'Allopurinol', 'Febuxostat', 'Colchicine', 'Dotinurad', 'Musculoskeletal', 'Thai Guideline 2569'],
      html_content: htmlContent,
      status: 'published',
      change_note: 'Initial seed of 5-chapter Gout & Hyperuricemia clinical reference grounded in Thai Guideline 2569',
    },
  }),
});

const json = await res.json();
console.log('HTTP', res.status, json.success ? `Published v${json.item.version} (${json.item.chapter_count} chapters)` : json);
if (!res.ok || !json.success) process.exit(1);
