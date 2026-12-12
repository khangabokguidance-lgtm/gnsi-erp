// Admission advertisement settings → what the bar and pop-up show (used by
// src/AdmissionAd.jsx and the landing page). Keys live in website_settings.
import { getYouTubeEmbed } from '../websiteApi';

export const AD_DEFAULTS = {
  title: 'Admissions Open 2027-28',
  text: '11th Batch · Navodaya · Sainik School · RMS · Foundation (Class 4) · Forms 10 – 25 Dec 2026 · Classes from 1st week of Jan 2027',
  image: '/ads/admission-2027-square.webp',
  imageSmall: '/ads/admission-2027-square-720.webp',
  video: '/ads/admission-2027.mp4',
  videoPoster: '/ads/admission-2027-video-poster.webp',
  phones: '+91-7630944831, +91-9856269094',
  apply: '/exam-registration',   // the online entrance form (same as the homepage pop-up's Apply online)
};

const yes = (v, fb = true) => {
  const s = String(v ?? '').trim().toLowerCase();
  if (!s) return fb;
  return ['yes', 'on', 'true', '1', 'open', 'show'].includes(s);
};

function toLocalDigits(p) {
  let d = String(p || '').replace(/\D/g, '');
  if (d.length === 10) d = '91' + d;
  return d.length >= 11 && d.length <= 13 ? d : '';
}

// Turns the website_settings rows into what the bar and pop-up show.
export function buildAd(cfg = {}) {
  const t = (k) => (typeof cfg[k] === 'string' ? cfg[k].trim() : '');
  const phones = (t('ad_phones') || AD_DEFAULTS.phones)
    .split(/[,;/\n]+/).map((x) => x.trim()).filter(Boolean)
    .map((label) => ({ label, digits: toLocalDigits(label) }))
    .filter((p) => p.digits)
    .slice(0, 3);
  const wa = toLocalDigits(t('ad_whatsapp')) || phones[0]?.digits || '';
  const until = /^\d{4}-\d{2}-\d{2}$/.test(t('ad_until')) ? t('ad_until') : '';
  const expired = until ? new Date(until + 'T23:59:59') < new Date() : false;
  const rawVideo = t('ad_video_url');
  const short = /youtube\.com\/shorts\/([\w-]+)/i.exec(rawVideo);
  const yt = short ? `https://www.youtube.com/embed/${short[1]}`
    : /(youtube\.com\/(watch|embed)|youtu\.be\/)/i.test(rawVideo) ? getYouTubeEmbed(rawVideo) : null;
  const video = rawVideo === 'none' ? null
    : yt ? { kind: 'youtube', src: yt }
    : { kind: 'file', src: /^(https?:\/\/|\/)/i.test(rawVideo) ? rawVideo : AD_DEFAULTS.video };
  const customImage = /^(https?:\/\/|\/)/i.test(t('ad_image_url')) ? t('ad_image_url') : '';
  return {
    on: yes(cfg.ad_on) && !expired,
    popup: yes(cfg.ad_popup),
    title: t('ad_title') || AD_DEFAULTS.title,
    text: t('ad_text') || AD_DEFAULTS.text,
    image: customImage || AD_DEFAULTS.image,
    imageSmall: customImage || AD_DEFAULTS.imageSmall,
    video,
    videoPoster: video?.kind === 'file' && video.src === AD_DEFAULTS.video ? AD_DEFAULTS.videoPoster : undefined,
    phones,
    wa,
    apply: t('ad_apply_link') || AD_DEFAULTS.apply,
  };
}
