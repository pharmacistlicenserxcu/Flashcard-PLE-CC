// scripts/seed-hiv-infographic.mjs
// Usage:
// POKEMON_CLOUD_SECRET="..." node scripts/seed-hiv-infographic.mjs ./hiv_aids_opportunistic_infections_6_chapter_clinical_reference_k2d.html

import crypto from 'node:crypto';
import fs from 'node:fs';

const htmlPath = process.argv[2] || './hiv_aids_opportunistic_infections_6_chapter_clinical_reference_k2d.html';
const secret = process.env.POKEMON_CLOUD_SECRET;
if (!secret) {
  console.error('Missing POKEMON_CLOUD_SECRET env var');
  process.exit(1);
}

const htmlContent = fs.readFileSync(htmlPath, 'utf8');

// Mint short-lived 5-minute admin HMAC session token matching PokemonCloud.gs / report-admin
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
      slug: 'hiv-aids-opportunistic-infections',
      title: 'HIV/AIDS & Opportunistic Infections (6-Chapter Clinical Reference)',
      subtitle: 'พยาธิสรีรวิทยา วงจรชีวิต เภสัชวิทยา ARV สูตร TLD/PMTCT จุดจำ DDI/PGx และ OI + PrEP/PEP',
      top_tag: 'CC',
      bank: 'CC',
      track: 'Clinic',
      topic: '8. Infectious diseases',
      subtopic: '8.6 HIV/AIDS & Opportunistic Infections',
      tags: ['HIV', 'AIDS', 'ARV', 'TLD', 'OI', 'PrEP', 'PEP', 'Infectious'],
      html_content: htmlContent,
      status: 'published',
      change_note: 'Initial seed of 6-chapter K2D clinical reference (96.6 KB)',
    },
  }),
});

const json = await res.json();
console.log('HTTP', res.status, json.success ? `Published v${json.item.version} (${json.item.chapter_count} chapters)` : json);
if (!res.ok || !json.success) process.exit(1);
