// supabase/functions/infographic-api/index.ts
// Deploy: supabase functions deploy infographic-api --no-verify-jwt

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const ALLOWED_ADMINS = new Set(['admin', 'maxnum']);
const VALID_TOP_TAGS = new Set(['CC', 'IP', 'PC', 'CLASSROOM']);
const VALID_BANKS = new Set(['CC', 'IP', 'PC', 'Y1', 'Y2', 'Y3', 'Y4', 'Y5']);
const VALID_TRACKS = new Set(['Clinic', 'Product', 'SAP']);
const VALID_STATUSES = new Set(['draft', 'published']);
const VALID_IMAGE_MIMES: Record<string, string> = {
  'image/webp': 'webp',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/svg+xml': 'svg',
};

const MAX_HTML_LENGTH = 1_500_000;
const MAX_IMAGE_BYTES = 2_621_440; // 2.5 MiB decoded limit

// Metadata-only projection: NEVER include html_content in list endpoints
const METADATA_COLUMNS = [
  'id',
  'slug',
  'title',
  'subtitle',
  'top_tag',
  'bank',
  'course_code',
  'track',
  'topic',
  'subtopic',
  'tags',
  'theme_config',
  'cover_image_url',
  'chapter_count',
  'has_interactive',
  'status',
  'version',
  'updated_by',
  'created_at',
  'updated_at',
].join(',');

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function toBase64UrlNoPad(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function constantTimeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const aBytes = enc.encode(a);
  const bBytes = enc.encode(b);
  if (aBytes.length !== bBytes.length) return false;
  let diff = 0;
  for (let i = 0; i < aBytes.length; i++) {
    diff |= aBytes[i] ^ bBytes[i];
  }
  return diff === 0;
}

async function verifyAdminSession(
  usernameRaw: unknown,
  tokenRaw: unknown,
  secret: string,
): Promise<{ ok: true; username: string } | { ok: false; reason: string }> {
  const username = String(usernameRaw ?? '').trim().toLowerCase();
  const token = String(tokenRaw ?? '').trim();

  if (!ALLOWED_ADMINS.has(username)) {
    return { ok: false, reason: 'ADMIN_USERNAME_NOT_ALLOWED' };
  }
  if (!token || !secret) {
    return { ok: false, reason: 'MISSING_SESSION_TOKEN' };
  }

  // Exact format: ${ownerUuid}.${expiresMs13}.${nonceUuid}.${base64urlNoPad}
  const items = token.split('.');
  if (items.length !== 4) {
    return { ok: false, reason: 'INVALID_TOKEN_FORMAT' };
  }

  const [ownerUuid, expiresMsStr, nonceUuid, providedSig] = items;
  if (!ownerUuid || !nonceUuid || !providedSig || !/^\d{13}$/.test(expiresMsStr)) {
    return { ok: false, reason: 'INVALID_TOKEN_SEGMENTS' };
  }

  const expiresMs = Number(expiresMsStr);
  if (!Number.isFinite(expiresMs) || expiresMs <= Date.now()) {
    return { ok: false, reason: 'SESSION_TOKEN_EXPIRED' };
  }

  const signedPayload = 'session:' + items.slice(0, 3).join('.');
  const enc = new TextEncoder();
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signatureBuffer = await crypto.subtle.sign('HMAC', cryptoKey, enc.encode(signedPayload));
  const expectedSig = toBase64UrlNoPad(new Uint8Array(signatureBuffer));

  if (!constantTimeEqual(expectedSig, providedSig)) {
    return { ok: false, reason: 'INVALID_TOKEN_SIGNATURE' };
  }

  return { ok: true, username };
}

function sanitizeSlug(input: unknown): string {
  return String(input ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

function detectChapterCount(html: string): number {
  const chapterIds = new Set<string>();
  const idRegex = /\bid\s*=\s*["'](chapter-[a-zA-Z0-9_-]+)["']/gi;
  let match: RegExpExecArray | null;
  while ((match = idRegex.exec(html)) !== null) {
    chapterIds.add(match[1].toLowerCase());
  }
  const editorialPageMatches = html.match(/class\s*=\s*["'][^"']*\beditorial-page\b[^"']*["']/gi);
  const editorialCount = editorialPageMatches ? editorialPageMatches.length : 0;
  return Math.max(1, chapterIds.size, editorialCount);
}

function detectInteractive(html: string): boolean {
  return /data-rx-widget=|recall-mode|drug-fullname|selectChapter\s*\(|toggleRecallMode\s*\(/i.test(html);
}

function sanitizeThemeConfig(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const obj = raw as Record<string, unknown>;
  const clean: Record<string, string> = {};
  if (typeof obj.accentColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(obj.accentColor.trim())) {
    clean.accentColor = obj.accentColor.trim();
  }
  if (typeof obj.fontFamily === 'string' && obj.fontFamily.trim().length <= 80) {
    clean.fontFamily = obj.fontFamily.trim().replace(/[;{}<>]/g, '');
  }
  if (typeof obj.baseFontSize === 'string' && /^\d{2}(\.\d)?px$/.test(obj.baseFontSize.trim())) {
    clean.baseFontSize = obj.baseFontSize.trim();
  }
  if (typeof obj.maxWidth === 'string' && /^\d{3,4}px$/.test(obj.maxWidth.trim())) {
    clean.maxWidth = obj.maxWidth.trim();
  }
  if (typeof obj.preset === 'string' && obj.preset.trim().length <= 40) {
    clean.preset = obj.preset.trim().replace(/[^a-zA-Z0-9_-]/g, '');
  }
  return clean;
}

function decodeBase64Payload(raw: string): Uint8Array {
  const stripped = raw.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  const binary = atob(stripped);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ success: false, error: 'METHOD_NOT_ALLOWED' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const pokemonCloudSecret = Deno.env.get('POKEMON_CLOUD_SECRET') ?? '';

  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ success: false, error: 'SERVER_MISCONFIGURED' }, 500);
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ success: false, error: 'INVALID_JSON_BODY' }, 400);
  }

  const action = String(body.action ?? '').trim();
  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    // =========================================================================
    // PUBLIC ACTION 1: list (published metadata only + topicCounts)
    // =========================================================================
    if (action === 'list') {
      const topTag = String(body.topTag ?? '').trim();
      const bank = String(body.bank ?? '').trim();
      const track = String(body.track ?? '').trim();
      const topic = String(body.topic ?? '').trim();
      const search = String(body.search ?? '').trim().toLowerCase();

      let query = supabase
        .from('clinical_infographics')
        .select(METADATA_COLUMNS)
        .eq('status', 'published')
        .order('updated_at', { ascending: false });

      if (topTag && VALID_TOP_TAGS.has(topTag)) query = query.eq('top_tag', topTag);
      if (bank && VALID_BANKS.has(bank)) query = query.eq('bank', bank);
      if (track && VALID_TRACKS.has(track)) query = query.eq('track', track);
      if (topic) query = query.eq('topic', topic);

      const { data, error } = await query;
      if (error) {
        return jsonResponse({ success: false, error: error.message }, 500);
      }

      let items = (data ?? []) as Array<Record<string, unknown>>;
      const topicCounts: Record<string, number> = {};
      for (const row of items) {
        const rowTopic = String(row.topic ?? '').trim();
        if (rowTopic) {
          topicCounts[rowTopic] = (topicCounts[rowTopic] ?? 0) + 1;
        }
      }

      if (search) {
        items = items.filter((row) => {
          const haystack = [
            row.title,
            row.subtitle,
            row.topic,
            row.subtopic,
            row.course_code,
            Array.isArray(row.tags) ? row.tags.join(' ') : '',
          ]
            .join(' ')
            .toLowerCase();
          return haystack.includes(search);
        });
      }

      return jsonResponse({
        success: true,
        items,
        topicCounts,
        total: items.length,
      });
    }

    // =========================================================================
    // PUBLIC ACTION 2: get (single published infographic with html_content)
    // =========================================================================
    if (action === 'get') {
      const slug = sanitizeSlug(body.slug);
      if (!slug) {
        return jsonResponse({ success: false, error: 'MISSING_SLUG' }, 400);
      }

      const { data, error } = await supabase
        .from('clinical_infographics')
        .select('*')
        .eq('slug', slug)
        .eq('status', 'published')
        .maybeSingle();

      if (error) {
        return jsonResponse({ success: false, error: error.message }, 500);
      }
      if (!data) {
        return jsonResponse({ success: false, error: 'NOT_FOUND' }, 404);
      }

      return jsonResponse({ success: true, item: data });
    }

    // =========================================================================
    // ADMIN AUTH GATE FOR ALL REMAINING ACTIONS
    // =========================================================================
    const authObj = (body.auth && typeof body.auth === 'object' ? body.auth : body) as Record<string, unknown>;
    const sessionCheck = await verifyAdminSession(
      authObj.username ?? body.username,
      authObj.token ?? body.token,
      pokemonCloudSecret,
    );
    if (!sessionCheck.ok) {
      return jsonResponse(
        { success: false, error: 'FORBIDDEN', reason: sessionCheck.reason },
        403,
      );
    }
    const adminUser = sessionCheck.username;

    // =========================================================================
    // ADMIN ACTION 3: adminList (draft + published metadata without html_content)
    // =========================================================================
    if (action === 'adminList') {
      const { data, error } = await supabase
        .from('clinical_infographics')
        .select(METADATA_COLUMNS)
        .order('updated_at', { ascending: false });

      if (error) {
        return jsonResponse({ success: false, error: error.message }, 500);
      }
      return jsonResponse({ success: true, items: data ?? [] });
    }

    // =========================================================================
    // ADMIN ACTION 4: adminGet (full row + latest 15 revisions metadata + media)
    // =========================================================================
    if (action === 'adminGet') {
      const id = String(body.id ?? '').trim();
      const slug = sanitizeSlug(body.slug);
      if (!id && !slug) {
        return jsonResponse({ success: false, error: 'MISSING_ID_OR_SLUG' }, 400);
      }

      let itemQuery = supabase.from('clinical_infographics').select('*');
      itemQuery = id ? itemQuery.eq('id', id) : itemQuery.eq('slug', slug);
      const { data: item, error: itemError } = await itemQuery.maybeSingle();

      if (itemError) {
        return jsonResponse({ success: false, error: itemError.message }, 500);
      }
      if (!item) {
        return jsonResponse({ success: false, error: 'NOT_FOUND' }, 404);
      }

      const [revisionsRes, mediaRes] = await Promise.all([
        supabase
          .from('clinical_infographic_revisions')
          .select('id, infographic_id, version, title, change_note, saved_by, created_at')
          .eq('infographic_id', item.id)
          .order('version', { ascending: false })
          .limit(15),
        supabase
          .from('clinical_infographic_media')
          .select('*')
          .eq('infographic_slug', item.slug)
          .order('created_at', { ascending: false })
          .limit(60),
      ]);

      return jsonResponse({
        success: true,
        item,
        revisions: revisionsRes.data ?? [],
        media: mediaRes.data ?? [],
      });
    }

    // =========================================================================
    // ADMIN ACTION 5: save (create/update + auto chapter_count + revision snapshot)
    // =========================================================================
    if (action === 'save') {
      const payload = (body.data && typeof body.data === 'object' ? body.data : body) as Record<string, unknown>;
      const id = String(payload.id ?? '').trim();
      const slug = sanitizeSlug(payload.slug);
      const title = String(payload.title ?? '').trim();
      const subtitle = String(payload.subtitle ?? '').trim();
      const htmlContent = String(payload.html_content ?? '');

      if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
        return jsonResponse({ success: false, error: 'INVALID_SLUG' }, 400);
      }
      if (!title) {
        return jsonResponse({ success: false, error: 'MISSING_TITLE' }, 400);
      }
      if (!htmlContent.trim()) {
        return jsonResponse({ success: false, error: 'EMPTY_HTML_CONTENT' }, 400);
      }
      if (htmlContent.length > MAX_HTML_LENGTH) {
        return jsonResponse({ success: false, error: 'HTML_CONTENT_TOO_LARGE_MAX_1_5MB' }, 400);
      }
      if (/src\s*=\s*["']data:image\/(?:png|jpeg|jpg|webp|gif);base64,/i.test(htmlContent)) {
        return jsonResponse(
          { success: false, error: 'BASE64_IMAGE_FORBIDDEN_USE_MEDIA_UPLOADER' },
          400,
        );
      }

      const topTag = VALID_TOP_TAGS.has(String(payload.top_tag ?? '')) ? String(payload.top_tag) : 'CC';
      const bank = VALID_BANKS.has(String(payload.bank ?? '')) ? String(payload.bank) : 'CC';
      const track = VALID_TRACKS.has(String(payload.track ?? '')) ? String(payload.track) : 'Clinic';
      const status = VALID_STATUSES.has(String(payload.status ?? '')) ? String(payload.status) : 'draft';
      const courseCode = String(payload.course_code ?? '').trim().slice(0, 40);
      const topic = String(payload.topic ?? '').trim().slice(0, 160);
      const subtopic = String(payload.subtopic ?? '').trim().slice(0, 200);
      const coverImageUrl = String(payload.cover_image_url ?? '').trim().slice(0, 500);
      const changeNote = String(payload.change_note ?? '').trim().slice(0, 240);
      const themeConfig = sanitizeThemeConfig(payload.theme_config);

      const rawTags = Array.isArray(payload.tags)
        ? payload.tags
        : String(payload.tags ?? '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
      const tags = Array.from(
        new Set(rawTags.map((t) => String(t).trim()).filter(Boolean).slice(0, 20)),
      );

      const chapterCount = detectChapterCount(htmlContent);
      const hasInteractive =
        typeof payload.has_interactive === 'boolean'
          ? payload.has_interactive
          : detectInteractive(htmlContent);

      // Lookup existing row by id first, otherwise by slug
      let existing: Record<string, unknown> | null = null;
      if (id) {
        const { data } = await supabase
          .from('clinical_infographics')
          .select('*')
          .eq('id', id)
          .maybeSingle();
        existing = data;
      }
      if (!existing) {
        const { data } = await supabase
          .from('clinical_infographics')
          .select('*')
          .eq('slug', slug)
          .maybeSingle();
        existing = data;
      }

      let savedItem: Record<string, unknown>;
      if (existing) {
        const nextVersion = Number(existing.version ?? 1) + 1;
        const { data: updated, error: updateErr } = await supabase
          .from('clinical_infographics')
          .update({
            slug,
            title,
            subtitle,
            top_tag: topTag,
            bank,
            course_code: courseCode,
            track,
            topic,
            subtopic,
            tags,
            html_content: htmlContent,
            theme_config: themeConfig,
            cover_image_url: coverImageUrl,
            chapter_count: chapterCount,
            has_interactive: hasInteractive,
            status,
            version: nextVersion,
            updated_by: adminUser,
          })
          .eq('id', existing.id)
          .select('*')
          .single();

        if (updateErr) {
          return jsonResponse({ success: false, error: updateErr.message }, 400);
        }
        savedItem = updated;
      } else {
        const { data: inserted, error: insertErr } = await supabase
          .from('clinical_infographics')
          .insert({
            slug,
            title,
            subtitle,
            top_tag: topTag,
            bank,
            course_code: courseCode,
            track,
            topic,
            subtopic,
            tags,
            html_content: htmlContent,
            theme_config: themeConfig,
            cover_image_url: coverImageUrl,
            chapter_count: chapterCount,
            has_interactive: hasInteractive,
            status,
            version: 1,
            updated_by: adminUser,
          })
          .select('*')
          .single();

        if (insertErr) {
          return jsonResponse({ success: false, error: insertErr.message }, 400);
        }
        savedItem = inserted;
      }

      // Snapshot saved version into clinical_infographic_revisions
      await supabase.from('clinical_infographic_revisions').insert({
        infographic_id: savedItem.id,
        version: savedItem.version,
        title: savedItem.title,
        html_content: htmlContent,
        theme_config: themeConfig,
        change_note: changeNote || (existing ? `อัปเดต v${savedItem.version}` : 'สร้างเอกสารเริ่มต้น v1'),
        saved_by: adminUser,
      });

      const { data: revisions } = await supabase
        .from('clinical_infographic_revisions')
        .select('id, infographic_id, version, title, change_note, saved_by, created_at')
        .eq('infographic_id', savedItem.id)
        .order('version', { ascending: false })
        .limit(15);

      return jsonResponse({
        success: true,
        item: savedItem,
        revisions: revisions ?? [],
      });
    }

    // =========================================================================
    // ADMIN ACTION 6: togglePublish (switch draft <-> published)
    // =========================================================================
    if (action === 'togglePublish') {
      const id = String(body.id ?? '').trim();
      const slug = sanitizeSlug(body.slug);
      const explicitStatus = String(body.status ?? '').trim();

      let findQuery = supabase.from('clinical_infographics').select('id, slug, status');
      findQuery = id ? findQuery.eq('id', id) : findQuery.eq('slug', slug);
      const { data: current, error: findErr } = await findQuery.maybeSingle();

      if (findErr || !current) {
        return jsonResponse({ success: false, error: 'NOT_FOUND' }, 404);
      }

      const nextStatus = VALID_STATUSES.has(explicitStatus)
        ? explicitStatus
        : current.status === 'published'
        ? 'draft'
        : 'published';

      const { data: updated, error: updErr } = await supabase
        .from('clinical_infographics')
        .update({ status: nextStatus, updated_by: adminUser })
        .eq('id', current.id)
        .select(METADATA_COLUMNS)
        .single();

      if (updErr) {
        return jsonResponse({ success: false, error: updErr.message }, 400);
      }

      return jsonResponse({ success: true, item: updated });
    }

    // =========================================================================
    // ADMIN ACTION 7: delete (delete infographic by id/slug)
    // =========================================================================
    if (action === 'delete') {
      const id = String(body.id ?? '').trim();
      const slug = sanitizeSlug(body.slug);
      if (!id && !slug) {
        return jsonResponse({ success: false, error: 'MISSING_ID_OR_SLUG' }, 400);
      }

      let delQuery = supabase.from('clinical_infographics').delete();
      delQuery = id ? delQuery.eq('id', id) : delQuery.eq('slug', slug);
      const { error } = await delQuery;

      if (error) {
        return jsonResponse({ success: false, error: error.message }, 400);
      }
      return jsonResponse({ success: true });
    }

    // =========================================================================
    // ADMIN ACTION 8: restoreRevision (restore html_content + theme_config as new version)
    // =========================================================================
    if (action === 'restoreRevision') {
      const revisionId = Number(body.revisionId);
      if (!Number.isFinite(revisionId) || revisionId <= 0) {
        return jsonResponse({ success: false, error: 'INVALID_REVISION_ID' }, 400);
      }

      const { data: rev, error: revErr } = await supabase
        .from('clinical_infographic_revisions')
        .select('*')
        .eq('id', revisionId)
        .maybeSingle();

      if (revErr || !rev) {
        return jsonResponse({ success: false, error: 'REVISION_NOT_FOUND' }, 404);
      }

      const { data: current, error: curErr } = await supabase
        .from('clinical_infographics')
        .select('*')
        .eq('id', rev.infographic_id)
        .maybeSingle();

      if (curErr || !current) {
        return jsonResponse({ success: false, error: 'INFOGRAPHIC_NOT_FOUND' }, 404);
      }

      const nextVersion = Number(current.version ?? 1) + 1;
      const chapterCount = detectChapterCount(rev.html_content);
      const hasInteractive = detectInteractive(rev.html_content);

      const { data: updated, error: updErr } = await supabase
        .from('clinical_infographics')
        .update({
          title: rev.title || current.title,
          html_content: rev.html_content,
          theme_config: rev.theme_config ?? {},
          chapter_count: chapterCount,
          has_interactive: hasInteractive,
          version: nextVersion,
          updated_by: adminUser,
        })
        .eq('id', current.id)
        .select('*')
        .single();

      if (updErr) {
        return jsonResponse({ success: false, error: updErr.message }, 400);
      }

      await supabase.from('clinical_infographic_revisions').insert({
        infographic_id: current.id,
        version: nextVersion,
        title: updated.title,
        html_content: updated.html_content,
        theme_config: updated.theme_config,
        change_note: `กู้คืนจากเวอร์ชัน v${rev.version}`,
        saved_by: adminUser,
      });

      const { data: revisions } = await supabase
        .from('clinical_infographic_revisions')
        .select('id, infographic_id, version, title, change_note, saved_by, created_at')
        .eq('infographic_id', current.id)
        .order('version', { ascending: false })
        .limit(15);

      return jsonResponse({
        success: true,
        item: updated,
        revisions: revisions ?? [],
      });
    }

    // =========================================================================
    // ADMIN ACTION 9: uploadImage (upload to infographic-media CDN + log row)
    // =========================================================================
    if (action === 'uploadImage') {
      const slug = sanitizeSlug(body.slug) || 'shared-media';
      const mimeType = String(body.mimeType ?? '').trim().toLowerCase();
      const base64Data = String(body.base64Data ?? '');
      const altText = String(body.altText ?? '').trim().slice(0, 240);
      const width = Math.max(0, Math.round(Number(body.width ?? 0)));
      const height = Math.max(0, Math.round(Number(body.height ?? 0)));

      if (!VALID_IMAGE_MIMES[mimeType]) {
        return jsonResponse({ success: false, error: 'UNSUPPORTED_IMAGE_MIME_TYPE' }, 400);
      }
      if (!base64Data) {
        return jsonResponse({ success: false, error: 'MISSING_IMAGE_DATA' }, 400);
      }

      let bytes: Uint8Array;
      try {
        bytes = decodeBase64Payload(base64Data);
      } catch {
        return jsonResponse({ success: false, error: 'INVALID_BASE64_DATA' }, 400);
      }

      if (bytes.byteLength === 0 || bytes.byteLength > MAX_IMAGE_BYTES) {
        return jsonResponse({ success: false, error: 'IMAGE_EXCEEDS_2_5MB_LIMIT' }, 400);
      }

      const ext = VALID_IMAGE_MIMES[mimeType];
      const rawName = String(body.filename ?? `image.${ext}`)
        .replace(/\.[^.]+$/, '')
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48) || 'clinical-fig';

      const storagePath = `${slug}/${Date.now()}-${rawName}.${ext}`;

      const { error: uploadErr } = await supabase.storage
        .from('infographic-media')
        .upload(storagePath, bytes, {
          contentType: mimeType,
          cacheControl: '31536000',
          upsert: false,
        });

      if (uploadErr) {
        return jsonResponse({ success: false, error: uploadErr.message }, 500);
      }

      const { data: pubData } = supabase.storage
        .from('infographic-media')
        .getPublicUrl(storagePath);
      const publicUrl = pubData.publicUrl;

      const { data: mediaRow, error: mediaErr } = await supabase
        .from('clinical_infographic_media')
        .insert({
          infographic_slug: slug,
          storage_path: storagePath,
          public_url: publicUrl,
          alt_text: altText,
          width,
          height,
          size_bytes: bytes.byteLength,
          uploaded_by: adminUser,
        })
        .select('*')
        .single();

      if (mediaErr) {
        return jsonResponse({ success: false, error: mediaErr.message }, 500);
      }

      return jsonResponse({
        success: true,
        publicUrl,
        storagePath,
        media: mediaRow,
      });
    }

    return jsonResponse({ success: false, error: `UNKNOWN_ACTION:${action}` }, 400);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'INTERNAL_ERROR';
    return jsonResponse({ success: false, error: message }, 500);
  }
});
