// websiteApi.js — GNSI Shared Data Layer
// Single source of truth for all LandingPage <-> WebsiteTab data.
// Table/column names match the real Supabase schema used by WebsiteTab.jsx
// (snake_case with underscores — e.g. website_rankers, created_at, is_featured).
// Import supabase from your existing ./supabase client.

import { supabase } from './supabase';

// Today's date as YYYY-MM-DD in the visitor's own timezone (IST for GNSI).
// toISOString() is UTC, which is 5½ hours behind India — between midnight
// and 5:30 AM it still returned yesterday's date.
function localToday() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// ─── IMAGE UPLOAD (Supabase Storage, gnsi-public bucket) ──────────────────
// Uploads a File straight from a WebsiteTab <input type="file"> into the
// public gnsi-public bucket and returns its public URL — the same URL
// shape every photo_url/image_url column on the site already expects, so
// callers can drop this straight into setForm({..., photo_url: url}).
// Folder is one of the existing conventional subfolders (rankers/gallery/
// faculty/banners/blog/…) so uploads land next to what's already there.
export async function uploadWebsiteImage(file, folder = 'misc') {
  if (!file) return { url: null, error: new Error('No file provided') };

  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const safeStem = (file.name.replace(/\.[^.]+$/, '') || 'image')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 40) || 'image';
  const path = `${folder}/${safeStem}-${Date.now()}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from('gnsi-public')
    .upload(path, file, { cacheControl: '3600', upsert: false, contentType: file.type || undefined });

  if (uploadError) {
    console.error('uploadWebsiteImage failed:', uploadError.message);
    return { url: null, error: uploadError };
  }

  const { data } = supabase.storage.from('gnsi-public').getPublicUrl(path);
  return { url: data?.publicUrl || null, error: null };
}

// ─── SETTINGS (website_settings) ────────────────────────────────────────────
export async function getSettings() {
  const { data, error } = await supabase.from('website_settings').select('key,value');
  if (error || !data) return {};
  return data.reduce((m, r) => {
    m[r.key] = r.value;
    return m;
  }, {});
}

export async function saveSettings(cfg) {
  const upserts = Object.entries(cfg)
    .filter(([, v]) => v !== undefined)
    .map(([key, value]) => ({
      key,
      value,
      updated_at: new Date().toISOString(),
    }));

  return supabase.from('website_settings').upsert(upserts, { onConflict: 'key' });
}

// ─── NOTICES (notices) ───────────────────────────────────────────────────────
export async function getActiveNotices(limit = 3) {
  const { data, error } = await supabase
    .from('notices')
    .select('id,title,body,description,priority,notice_date,created_at')
    .eq('is_archived', false)
    .eq('is_public', true)
    .eq('status', 'Published')
    .order('notice_date', { ascending: false })
    .limit(limit);

  if (error) return [];
  // ERP notices store text in `description`; website ones in `body`.
  // Urgent (ERP) is treated as High (website) so the red marker shows.
  return (data || []).map((n) => ({
    ...n,
    body: n.body || n.description || '',
    priority: n.priority === 'Urgent' ? 'High' : n.priority,
  }));
}

export async function getAllNotices(limit = 40) {
  const { data, error } = await supabase
    .from('notices')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) return [];
  return data || [];
}

export async function saveNotice(form, editingId = null) {
  const payload = {
    title: form.title,
    body: form.body,
    priority: form.priority || 'Medium',
    notice_date: form.notice_date,
    // keep the ERP-side columns in sync so the notice shows in both places
    description: form.body,
    publish_date: form.notice_date,
    is_public: true,
    status: 'Published',
    is_archived: false,
  };

  if (editingId) {
    return supabase.from('notices').update(payload).eq('id', editingId);
  }

  return supabase.from('notices').insert(payload);
}

export async function archiveNotice(id, current) {
  return supabase.from('notices').update({ is_archived: !current }).eq('id', id);
}

export async function deleteNotice(id) {
  return supabase.from('notices').delete().eq('id', id);
}

// ─── ENQUIRIES (enquiries) ───────────────────────────────────────────────────
export async function submitEnquiry(form) {
  // form: { student_name, parent_name, phone, class_grade, course, message }
  const res = await supabase.from('enquiries').insert({
    student_name: form.student_name,
    parent_name: form.parent_name || '',
    phone: form.phone,
    class_grade: form.class_grade || '',
    course: form.course || '',
    message: form.message || '',
    replied: false,
    created_at: new Date().toISOString(),
  });

  // Also drop the lead into the Reception → Enquiry pipeline (the Admissions
  // "enquiry to enrolment" funnel) so the front office can follow it up
  // there. Best-effort: the website inbox row above is the source of truth,
  // so a failure here must never fail the visitor's submission.
  if (!res.error) {
    try {
      const today = new Date().toISOString().slice(0, 10);
      const { error } = await supabase.from('reception_enquiries').insert({
        student_name: form.student_name,
        parent_name: form.parent_name || '',
        phone: form.phone,
        class_interest: [form.course, form.class_grade].filter(Boolean).join(' · '),
        source: 'Website',
        enquiry_date: today,
        follow_up_date: today,
        status: 'New',
        remarks: form.message || '',
      });
      if (error) console.warn('Reception enquiry sync skipped:', error.message);
    } catch (e) {
      console.warn('Reception enquiry sync skipped:', e);
    }
  }
  return res;
}

export async function submitScholarRegistration(form) {
  // Reuses enquiries table; prefix course with 'SCHOLAR:'
  const res = await supabase.from('enquiries').insert({
    student_name: form.student_name,
    parent_name: form.parent_name || '',
    phone: form.phone,
    class_grade: form.class_age || '',
    course: 'SCHOLAR: ' + (form.type || 'Free Demo'),
    message: 'Scholarship/Demo registration from website.',
    replied: false,
    created_at: new Date().toISOString(),
  });

  // Mirror into Reception → Enquiry so the front office follows it up
  // (best-effort; the website inbox row is the source of truth).
  if (!res.error) {
    try {
      const today = new Date().toISOString().slice(0, 10);
      const { error } = await supabase.from('reception_enquiries').insert({
        student_name: form.student_name,
        parent_name: form.parent_name || '',
        phone: form.phone,
        class_interest: ['Scholarship: ' + (form.type || 'Free Demo'), form.class_age].filter(Boolean).join(' · '),
        source: 'Website',
        enquiry_date: today,
        follow_up_date: today,
        status: 'New',
        remarks: 'Scholarship/Demo registration from website.',
      });
      if (error) console.warn('Reception scholarship sync skipped:', error.message);
    } catch (e) {
      console.warn('Reception scholarship sync skipped:', e);
    }
  }
  return res;
}

export async function submitGrievance(form) {
  // Use the caller's ticket ID when given, so the number shown to the
  // parent on screen is the same one saved in the enquiries table.
  const ticketId = form.ticket_id || ('GNSI-GRV-' + Date.now().toString().slice(-6));

  const res = await supabase.from('enquiries').insert({
    student_name: form.student_name || 'Anonymous',
    parent_name: form.parent_name || '',
    phone: form.phone || '',
    class_grade: '',
    course: 'GRIEVANCE: ' + ticketId,
    message: form.message,
    replied: false,
    created_at: new Date().toISOString(),
  });
  // Mirror into the Grievances module (best-effort; the website inbox row
  // above is the source of truth).
  if (!res.error) {
    try {
      const { error } = await supabase.from('grievances').insert({
        subject: ticketId,
        category: (form.message || '').match(/^\[([^\]]+)\]/)?.[1] || 'General',
        description: `${ticketId}\n${form.message || ''}`,
        source: 'parent_portal',
        filed_by_name: form.student_name || 'Anonymous',
        filed_by_contact: form.phone || null,
        status: 'Open',
      });
      if (error) console.warn('Grievance module sync skipped:', error.message);
    } catch (e) {
      console.warn('Grievance module sync skipped:', e);
    }
  }
  return { ...res, ticketId };
}

export async function getAllEnquiries() {
  const { data, error } = await supabase
    .from('enquiries')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) return [];
  return data || [];
}

export async function markEnquiryReplied(id) {
  return supabase
    .from('enquiries')
    .update({
      replied: true,
      replied_at: new Date().toISOString(),
    })
    .eq('id', id);
}

export async function deleteEnquiry(id) {
  return supabase.from('enquiries').delete().eq('id', id);
}

// ─── RANKERS (website_rankers) ───────────────────────────────────────────────
export async function getRankers() {
  const { data, error } = await supabase
    .from('website_rankers')
    .select('*')
    .order('sort_order')
    .order('id');

  if (error) return [];
  return data || [];
}

export async function saveRanker(form, editingId = null) {
  if (editingId) {
    return supabase.from('website_rankers').update(form).eq('id', editingId);
  }

  return supabase.from('website_rankers').insert(form);
}

export async function deleteRanker(id) {
  return supabase.from('website_rankers').delete().eq('id', id);
}

// ─── RANKER SESSIONS (year-wise Toppers' Wall) ─────────────────────────────
// Each ranker row carries a `session` like "2025–26" (column added by the
// ALTER TABLE shown in Website Manager → Ranker Wall). Older rows without
// one fall back to a session written inside their Batch text
// ("Batch 2024-25" → "2024–25"); anything else is grouped as "Earlier".
export const EARLIER_SESSION = 'Earlier';

export function normalizeSession(text) {
  const m = String(text || '').match(/(20\d{2})\s*[–—\-/]\s*(\d{2,4})/);
  if (!m) return '';
  const start = parseInt(m[1], 10);
  return `${start}–${String(start + 1).slice(-2)}`;
}

export function rankerSession(r) {
  return normalizeSession(r && r.session) || normalizeSession(r && r.batch) || EARLIER_SESSION;
}

// Sessions offered in the admin dropdown: next session down to 2016–17
// (the year GNSI was founded), newest first.
export function sessionOptions() {
  const now = new Date();
  // Academic session turns over in April (e.g. Apr 2026 → "2026–27").
  const current = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  const out = [];
  for (let y = current + 1; y >= 2016; y--) out.push(`${y}–${String(y + 1).slice(-2)}`);
  return out;
}

// → [{ session: '2025–26', rankers: [...] }, …] newest session first,
// "Earlier" last. Keeps each session's rankers in sort_order.
export function groupRankersBySession(rows) {
  const map = new Map();
  (rows || []).forEach((r) => {
    const k = rankerSession(r);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(r);
  });
  return [...map.entries()]
    .sort(([a], [b]) => {
      if (a === EARLIER_SESSION) return 1;
      if (b === EARLIER_SESSION) return -1;
      return parseInt(b, 10) - parseInt(a, 10);
    })
    .map(([session, rankers]) => ({ session, rankers }));
}

// ─── GALLERY (website_gallery) ────────────────────────────────────────────────
export async function getGallery() {
  const { data, error } = await supabase
    .from('website_gallery')
    .select('*')
    .order('sort_order')
    .order('created_at');

  if (error) return [];
  return data || [];
}

export async function addGalleryImage(form) {
  return supabase.from('website_gallery').insert({
    ...form,
    created_at: new Date().toISOString(),
  });
}

export async function updateGalleryCaption(id, caption) {
  return supabase.from('website_gallery').update({ caption }).eq('id', id);
}

export async function deleteGalleryImage(id) {
  return supabase.from('website_gallery').delete().eq('id', id);
}

// ─── VIDEOS (website_videos) ───────────────────────────────────────────────────
export function getYouTubeThumb(url) {
  const m = url?.match(
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([^&?\s]+)/
  );
  return m ? `https://img.youtube.com/vi/${m[1]}/mqdefault.jpg` : null;
}

export function getYouTubeEmbed(url) {
  const m = url?.match(
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([^&?\s]+)/
  );
  return m ? `https://www.youtube.com/embed/${m[1]}` : url;
}

export async function getVideos() {
  const { data, error } = await supabase
    .from('website_videos')
    .select('*')
    .order('sort_order')
    .order('created_at', { ascending: false });

  if (error) return [];
  return data || [];
}

export async function saveVideo(form, editingId = null) {
  const payload = {
    ...form,
    youtube_url: form.youtube_url ? getYouTubeEmbed(form.youtube_url) : form.youtube_url,
  };

  if (editingId) {
    return supabase.from('website_videos').update(payload).eq('id', editingId);
  }

  return supabase.from('website_videos').insert(payload);
}

export async function deleteVideo(id) {
  return supabase.from('website_videos').delete().eq('id', id);
}

// ─── BLOG (website_blog) ────────────────────────────────────────────────────
export async function getPublishedPosts(limit = 6) {
  const { data, error } = await supabase
    .from('website_blog')
    .select('id,title,body,category,image_url,published_date')
    .eq('is_published', true)
    .order('published_date', { ascending: false })
    .limit(limit);

  if (error) return [];
  return data || [];
}

export async function getAllPosts(limit = 20) {
  const { data, error } = await supabase
    .from('website_blog')
    .select('*')
    .order('published_date', { ascending: false })
    .limit(limit);

  if (error) return [];
  return data || [];
}

export async function savePost(form, editingId = null) {
  if (editingId) {
    return supabase.from('website_blog').update(form).eq('id', editingId);
  }

  return supabase.from('website_blog').insert(form);
}

export async function togglePostPublished(id, current) {
  return supabase.from('website_blog').update({ is_published: !current }).eq('id', id);
}

export async function deletePost(id) {
  return supabase.from('website_blog').delete().eq('id', id);
}

// ─── REVIEWS (website_reviews) ─────────────────────────────────────────────
export async function getFeaturedReviews(limit = 6) {
  const { data, error } = await supabase
    .from('website_reviews')
    .select('id,reviewer_name,review_text,rating,review_date')
    .eq('is_featured', true)
    .order('review_date', { ascending: false })
    .limit(limit);

  if (error) return [];
  return data || [];
}

export async function getAllReviews() {
  const { data, error } = await supabase
    .from('website_reviews')
    .select('*')
    .order('is_featured', { ascending: false })
    .order('review_date', { ascending: false });

  if (error) return [];
  return data || [];
}

export async function saveReview(form, editingId = null) {
  if (editingId) {
    return supabase.from('website_reviews').update(form).eq('id', editingId);
  }

  return supabase.from('website_reviews').insert(form);
}

export async function toggleReviewFeatured(id, current) {
  return supabase.from('website_reviews').update({ is_featured: !current }).eq('id', id);
}

export async function deleteReview(id) {
  return supabase.from('website_reviews').delete().eq('id', id);
}

// ─── QUESTION PAPERS (website_papers) ───────────────────────────────────────
export async function getPapers() {
  const { data, error } = await supabase
    .from('website_papers')
    .select('*')
    .order('exam_type')
    .order('year', { ascending: false });

  if (error) return [];
  return data || [];
}

export async function savePaper(form, editingId = null) {
  if (editingId) {
    return supabase.from('website_papers').update(form).eq('id', editingId);
  }

  return supabase.from('website_papers').insert(form);
}

export async function deletePaper(id) {
  return supabase.from('website_papers').delete().eq('id', id);
}

// ─── RESULT BANNERS (website_result_banners) ───────────────────────────────
export async function getActiveBanners() {
  const { data, error } = await supabase
    .from('website_result_banners')
    .select('*')
    .eq('is_active', true)
    .order('sort_order')
    .order('created_at', { ascending: false });

  if (error) return [];
  return data || [];
}

export async function getAllBanners() {
  const { data, error } = await supabase
    .from('website_result_banners')
    .select('*')
    .order('sort_order')
    .order('created_at', { ascending: false });

  if (error) return [];
  return data || [];
}

export async function saveBanner(form, editingId = null) {
  if (editingId) {
    return supabase.from('website_result_banners').update(form).eq('id', editingId);
  }

  return supabase.from('website_result_banners').insert(form);
}

export async function toggleBannerActive(id, current) {
  return supabase.from('website_result_banners').update({ is_active: !current }).eq('id', id);
}

export async function deleteBanner(id) {
  return supabase.from('website_result_banners').delete().eq('id', id);
}

// ─── FACULTY GROUPS — pure helpers live in ./facultyGroups (tested) ─────
import { FACULTY_GROUPS, inferFacultyGroup, facultyGroup, groupFaculty, sortFacultyByGroup } from './facultyGroups';
export { FACULTY_GROUPS, inferFacultyGroup, facultyGroup, groupFaculty, sortFacultyByGroup };

// True when a Supabase error says website_faculty has no `category` column
// yet (the one-time SQL in Website Manager → Faculty hasn't been run).
export const isMissingCategoryColumn = (error) =>
  !!error && /category/i.test(error.message || '') && /(column|schema cache)/i.test(error.message || '');

// ─── FACULTY (website_faculty) ───────────────────────────────────────────────
export async function getFaculty() {
  const { data, error } = await supabase
    .from('website_faculty')
    .select('*')
    .order('sort_order')
    .order('name');

  if (error) return [];
  return data || [];
}

export async function saveFaculty(form, editingId = null) {
  const run = (payload) => (editingId
    ? supabase.from('website_faculty').update(payload).eq('id', editingId)
    : supabase.from('website_faculty').insert(payload));
  const res = await run(form);
  // Category column not added yet: save everything else so nothing is lost,
  // and tell the caller (the group is then read from the Role words).
  if (res.error && 'category' in (form || {}) && isMissingCategoryColumn(res.error)) {
    const rest = { ...form };
    delete rest.category;
    const retry = await run(rest);
    return { ...retry, categoryMissing: true };
  }
  return res;
}

// ─── ERP STAFF → WEBSITE FACULTY ─────────────────────────────────────────
// Staff module rows (staff_profiles) for the "Import from ERP Staff" picker
// in Website Manager → Faculty. Needs a staff login (the table is private);
// the public site never reads it — it only reads website_faculty.
export async function getErpStaffForWebsite() {
  const { data, error } = await supabase.from('staff_profiles').select('*').limit(2000);
  if (error) return { rows: [], error };
  const rows = (data || [])
    .filter((r) => r && r.name && !/inactive|left|resign|terminat|relieved/i.test(String(r.status || '')))
    .map((r) => ({
      id: r.id,
      name: String(r.name).trim(),
      role: String(r.designation || r.role_title || r.position || '').trim(),
      department: String(r.department || '').trim(),
      photo_url: r.photo_url || r.photo || r.avatar_url || r.image_url || '',
    }));
  return { rows, error: null };
}

// ─── ERP STUDENTS → TOPPERS' WALL ────────────────────────────────────────
// Search the Students module by name (or an exact GCC no.) to fill the Toppers' Wall
// form (Website Manager → Ranker Wall). Staff login only.
export async function searchErpStudents(term) {
  const q = String(term || '').trim();
  if (q.length < 2) return [];
  const safe = q.replace(/[%,()_\\]/g, ' ').trim();
  let query = supabase.from('students').select('*');
  query = /^\d+$/.test(safe) ? query.eq('gcc_no', safe) : query.ilike('name', `%${safe}%`);
  const { data, error } = await query
    .is('deleted_at', null)
    .order('name')
    .limit(12);
  if (error) return [];
  return data || [];
}

// Copies a student's ERP photo (public URL, or the private `gnsi` bucket via
// photo_path) into the public gnsi-public/rankers/ folder and returns the
// public URL. Only runs when an admin clicks "Use ERP photo" for a topper.
export async function copyStudentPhotoToWebsite(student) {
  try {
    let src = student?.photo_url || '';
    if (!src && student?.photo_path) {
      const { data } = await supabase.storage.from('gnsi').createSignedUrl(student.photo_path, 600);
      src = data?.signedUrl || '';
    }
    if (!src) return { url: null, error: new Error('This student has no photo in the ERP') };
    const blob = await (await fetch(src)).blob();
    const ext = (blob.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
    const name = String(student.name || 'student').replace(/[^a-z0-9]+/gi, '-').toLowerCase();
    const file = new File([blob], `${name}.${ext}`, { type: blob.type || 'image/jpeg' });
    return uploadWebsiteImage(file, 'rankers');
  } catch (e) {
    return { url: null, error: e };
  }
}

export async function deleteFaculty(id) {
  return supabase.from('website_faculty').delete().eq('id', id);
}

// ─── EVENTS (website_events) ─────────────────────────────────────────────────
// Public landing page only ever needs active, upcoming events (soonest first).
export async function getEvents(limit) {
  const today = localToday();
  let query = supabase
    .from('website_events')
    .select('*')
    .eq('is_active', true)
    .gte('event_date', today)
    .order('event_date', { ascending: true })
    .order('sort_order', { ascending: true });

  if (limit) query = query.limit(limit);

  const { data, error } = await query;
  if (error) return [];
  return data || [];
}

// Admin view shows everything — past, hidden, future — for management.
export async function getAllEvents() {
  const { data, error } = await supabase
    .from('website_events')
    .select('*')
    .order('event_date', { ascending: true })
    .order('sort_order', { ascending: true });

  if (error) return [];
  return data || [];
}

export async function saveEvent(form, editingId = null) {
  if (editingId) {
    return supabase.from('website_events').update(form).eq('id', editingId);
  }

  return supabase.from('website_events').insert(form);
}

export async function toggleEventActive(id, current) {
  return supabase.from('website_events').update({ is_active: !current }).eq('id', id);
}

export async function deleteEvent(id) {
  return supabase.from('website_events').delete().eq('id', id);
}

// ─── SITE STATS (stored as rows in website_settings — no new table needed) ─
// Every figure comes only from what an admin has entered in Website Manager
// → Settings. There are no built-in default numbers: a setting left empty
// stays empty, and the landing page hides that figure instead of showing
// a made-up one.
export async function getStats() {
  return getSettings();
}

export async function saveStats(stats) {
  return saveSettings(stats);
}

// ─── TESTIMONIALS (website_testimonials) ───────────────────────────────────
// Distinct from website_reviews (Google Reviews): these are the "What
// Parents Say" quote-slider cards. No reviewer name is shown on the
// public site by default — just "Parent" — to protect student privacy.
export async function getFeaturedTestimonials(limit = 8) {
  const { data, error } = await supabase
    .from('website_testimonials')
    .select('id,quote,attribution,rating,sort_order')
    .eq('is_featured', true)
    .order('sort_order')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) return [];
  return data || [];
}

export async function getAllTestimonials() {
  const { data, error } = await supabase
    .from('website_testimonials')
    .select('*')
    .order('is_featured', { ascending: false })
    .order('sort_order');

  if (error) return [];
  return data || [];
}

export async function saveTestimonial(form, editingId = null) {
  if (editingId) {
    return supabase.from('website_testimonials').update(form).eq('id', editingId);
  }

  return supabase.from('website_testimonials').insert(form);
}

export async function toggleTestimonialFeatured(id, current) {
  return supabase.from('website_testimonials').update({ is_featured: !current }).eq('id', id);
}

export async function deleteTestimonial(id) {
  return supabase.from('website_testimonials').delete().eq('id', id);
}

// ─── EXAM CALENDAR (website_exam_calendar) ─────────────────────────────────
export async function getExamCalendar() {
  const { data, error } = await supabase
    .from('website_exam_calendar')
    .select('*')
    .order('sort_order')
    .order('exam_date_sort');

  if (error) return [];
  return data || [];
}

export async function saveExamCalendarRow(form, editingId = null) {
  if (editingId) {
    return supabase.from('website_exam_calendar').update(form).eq('id', editingId);
  }

  return supabase.from('website_exam_calendar').insert(form);
}

export async function deleteExamCalendarRow(id) {
  return supabase.from('website_exam_calendar').delete().eq('id', id);
}

// ─── IMPORTANT DATES TIMELINE (website_timeline) ───────────────────────────
export async function getTimeline() {
  const { data, error } = await supabase
    .from('website_timeline')
    .select('*')
    .order('sort_order')
    .order('event_date');

  if (error) return [];
  return data || [];
}

export async function saveTimelineItem(form, editingId = null) {
  if (editingId) {
    return supabase.from('website_timeline').update(form).eq('id', editingId);
  }

  return supabase.from('website_timeline').insert(form);
}

export async function deleteTimelineItem(id) {
  return supabase.from('website_timeline').delete().eq('id', id);
}

// ─── LIVE KPI (Dashboard Panel on Landing Page) ────────────────────────────
// Every figure comes from the real ERP tables. A figure whose query fails
// comes back as null, and the landing page hides that row instead of
// showing a made-up or stale number.
//   staff          → staff_profiles, status = 'Active'
//   present        → attendance, today, status = 'Present'
//   activeStudents → studentQueries.getActiveStudentCount() (same
//                    "active student" rule the whole ERP uses)
//   exams          → exam_schedule: distinct exams with a sitting today or later
//   nextExam       → earliest upcoming exam_schedule date + its exam_types name
//   enquiries      → enquiries not yet replied to
//   latestNotice   → newest non-archived notice
export async function getLiveKPIs() {
  const today = localToday();
  const countOf = (res) => (res && !res.error && typeof res.count === 'number' ? res.count : null);

  const [staffRes, attRes, schedRes, enqRes, noticeRes, studentCount] = await Promise.all([
    supabase.from('staff_profiles').select('id', { count: 'exact', head: true }).eq('status', 'Active'),
    supabase
      .from('attendance')
      .select('id', { count: 'exact', head: true })
      .eq('date', today)
      .eq('status', 'Present'),
    supabase
      .from('exam_schedule')
      .select('exam_type_id, exam_date')
      .gte('exam_date', today)
      .order('exam_date', { ascending: true })
      .limit(500),
    supabase
      .from('enquiries')
      .select('id', { count: 'exact', head: true })
      .eq('replied', false),
    supabase
      .from('notices')
      .select('title')
      .eq('is_archived', false)
      .eq('is_public', true)
      .eq('status', 'Published')
      .order('created_at', { ascending: false })
      .limit(1),
    import('./studentQueries')
      .then((m) => m.getActiveStudentCount())
      .then((r) => (typeof r === 'number' ? r : (r?.count ?? (typeof r?.data === 'number' ? r.data : null))))
      .catch(() => null),
  ]);

  let exams = null;
  let nextExam = null;
  if (!schedRes.error && Array.isArray(schedRes.data)) {
    const rows = schedRes.data;
    exams = new Set(rows.map((r) => r.exam_type_id)).size;
    if (rows.length) {
      const first = rows[0];
      let name = '';
      const { data: et } = await supabase.from('exam_types').select('name').eq('id', first.exam_type_id).maybeSingle();
      if (et?.name) name = et.name;
      const d = new Date(first.exam_date + 'T00:00:00');
      const dateText = d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
      nextExam = name ? `${name} · ${dateText}` : dateText;
    } else {
      nextExam = 'None scheduled';
    }
  }

  return {
    staff: countOf(staffRes),
    present: countOf(attRes),
    activeStudents: studentCount,
    exams,
    nextExam,
    enquiries: countOf(enqRes),
    latestNotice: noticeRes.error ? null : (noticeRes.data?.[0]?.title ?? 'No active notices'),
  };
}
// ─── FILE UPLOAD (PDFs etc.) — same bucket as images ─────────────────────
export async function uploadWebsiteFile(file, folder = 'files') {
  return uploadWebsiteImage(file, folder);
}

// ─── FACILITIES (website_facilities) ────────────────────────────────────────
// { title, description, points (one per line), icon, photo_url, sort_order, is_active }
export async function getFacilities(includeHidden = false) {
  let q = supabase.from('website_facilities').select('*').order('sort_order').order('id');
  if (!includeHidden) q = q.eq('is_active', true);
  const { data, error } = await q;
  if (error) return [];
  return data || [];
}
export async function saveFacility(form, editingId = null) {
  if (editingId) return supabase.from('website_facilities').update(form).eq('id', editingId);
  return supabase.from('website_facilities').insert(form);
}
export async function deleteFacility(id) {
  return supabase.from('website_facilities').delete().eq('id', id);
}

// ─── MOCK TESTS (website_mock_tests) ────────────────────────────────────────
// { title, exam_type, details, test_date, pdf_url, answer_key_url, sort_order, is_active }
export async function getMockTests(includeHidden = false) {
  let q = supabase.from('website_mock_tests').select('*').order('sort_order').order('test_date', { ascending: false });
  if (!includeHidden) q = q.eq('is_active', true);
  const { data, error } = await q;
  if (error) return [];
  return data || [];
}
export async function saveMockTest(form, editingId = null) {
  if (editingId) return supabase.from('website_mock_tests').update(form).eq('id', editingId);
  return supabase.from('website_mock_tests').insert(form);
}
export async function deleteMockTest(id) {
  return supabase.from('website_mock_tests').delete().eq('id', id);
}

// ─── FAQ (website_faq) ──────────────────────────────────────────────────────
// { question, answer, category, sort_order, is_active }
export async function getFaqs(includeHidden = false) {
  let q = supabase.from('website_faq').select('*').order('sort_order').order('id');
  if (!includeHidden) q = q.eq('is_active', true);
  const { data, error } = await q;
  if (error) return [];
  return data || [];
}
export async function saveFaq(form, editingId = null) {
  if (editingId) return supabase.from('website_faq').update(form).eq('id', editingId);
  return supabase.from('website_faq').insert(form);
}
export async function deleteFaq(id) {
  return supabase.from('website_faq').delete().eq('id', id);
}
// ─── TC / ALUMNI REQUESTS & CAREER APPLICATIONS ─────────────────────────────
// Both land in the website enquiries inbox (Website → Enquiries), tagged by a
// course prefix, so the office sees them without any new table.
export async function submitTcRequest(form) {
  return supabase.from('enquiries').insert({
    student_name: form.student_name,
    parent_name: form.parent_name || '',
    phone: form.phone,
    class_grade: form.passout_year || '',
    course: 'TC REQUEST: ' + (form.request_type || 'Transfer Certificate'),
    message: [form.gcc_no ? `GCC No: ${form.gcc_no}` : '', form.message || ''].filter(Boolean).join('\n'),
    replied: false,
    created_at: new Date().toISOString(),
  });
}

export async function submitCareerApplication(form) {
  return supabase.from('enquiries').insert({
    student_name: form.name,
    parent_name: '',
    phone: form.phone,
    class_grade: form.experience || '',
    course: 'CAREER: ' + (form.position || 'General'),
    message: [form.email ? `Email: ${form.email}` : '', form.qualification ? `Qualification: ${form.qualification}` : '', form.resume_url ? `Resume: ${form.resume_url}` : '', form.message || ''].filter(Boolean).join('\n'),
    replied: false,
    created_at: new Date().toISOString(),
  });
}
