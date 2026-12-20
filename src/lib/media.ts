/**
 * Finds YouTube, Google Drive and Google Photos links in a wall post, so the wall can show
 * a video player or a picture instead of the bare link.
 * Nothing is uploaded or stored: the post keeps only the link.
 */

export type Media = { kind: "youtube"; id: string; start: number } | { kind: "drive"; id: string } | { kind: "gphotos"; url: string };

const URL_RE = /https?:\/\/[^\s<>"']+/gi;
const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const DRIVE_ID = /^[A-Za-z0-9_-]{20,100}$/;
export const MAX_MEDIA = 4;

/** "1m30s", "90" or "90s" → seconds. */
function seconds(t: string | null) {
  if (!t) return 0;
  if (/^\d+$/.test(t)) return Number(t);
  const m = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 0;
}

function toMedia(raw: string): Media | null {
  let u: URL;
  try {
    u = new URL(raw.replace(/[).,!?]+$/, ""));
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^(www|m|music)\./, "");
  const parts = u.pathname.split("/").filter(Boolean);

  if (host === "youtu.be" || host === "youtube.com" || host === "youtube-nocookie.com") {
    let id: string | null = null;
    if (host === "youtu.be") id = parts[0] ?? null;
    else if (parts[0] === "watch") id = u.searchParams.get("v");
    else if (["shorts", "embed", "live", "v"].includes(parts[0])) id = parts[1] ?? null;
    if (id && YT_ID.test(id)) return { kind: "youtube", id, start: seconds(u.searchParams.get("t") ?? u.searchParams.get("start")) };
    return null;
  }

  // Google Photos share links: the server looks up the photo (see /api/photo).
  const gp = googlePhotosLink(u);
  if (gp) return { kind: "gphotos", url: gp };

  if (host === "drive.google.com" || host === "docs.google.com") {
    let id: string | null = null;
    const d = parts.indexOf("d");
    if (parts[0] === "file" && d === 1) id = parts[2] ?? null;
    else if (parts[0] === "open" || parts[0] === "uc" || parts[0] === "thumbnail") id = u.searchParams.get("id");
    if (id && DRIVE_ID.test(id)) return { kind: "drive", id };
  }
  return null;
}

/** A Google Photos share link, tidied, or null. */
export function googlePhotosLink(u: URL): string | null {
  if (u.protocol !== "https:") return null;
  if (u.hostname === "photos.app.goo.gl" && /^\/[A-Za-z0-9_-]{6,40}$/.test(u.pathname)) return `https://photos.app.goo.gl${u.pathname}`;
  if (u.hostname === "photos.google.com" && /^\/(u\/\d+\/)?share\/[A-Za-z0-9_-]{10,200}(\/photo\/[A-Za-z0-9_-]{10,200})?$/.test(u.pathname)) {
    const key = u.searchParams.get("key");
    return `https://photos.google.com${u.pathname}${key && /^[A-Za-z0-9_-]{5,200}$/.test(key) ? `?key=${key}` : ""}`;
  }
  return null;
}

/** The post's text without the media links, plus the media found (at most MAX_MEDIA). */
export function parseMedia(body: string): { text: string; media: Media[] } {
  const media: Media[] = [];
  const text = body.replace(URL_RE, (raw) => {
    const m = media.length < MAX_MEDIA ? toMedia(raw) : null;
    if (!m) return raw;
    media.push(m);
    return raw.match(/[).,!?]+$/)?.[0] ?? ""; // keep punctuation that came after the link
  });
  return { text: text.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim(), media };
}

/** Short alert text: "Look at this! ▶️ Video" rather than a long link. */
export function mediaSummary(body: string) {
  const { text, media } = parseMedia(body);
  const videos = media.filter((m) => m.kind === "youtube").length;
  const pics = media.length - videos;
  const tags = [videos && (videos === 1 ? "▶️ Video" : `▶️ ${videos} videos`), pics && (pics === 1 ? "🖼️ Picture" : `🖼️ ${pics} pictures`)].filter(Boolean);
  return [text, tags.join(" · ")].filter(Boolean).join(" ") || body;
}

export const youtubeThumb = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
export const youtubeEmbed = (id: string, start: number) =>
  `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1${start ? `&start=${start}` : ""}`;
export const youtubeLink = (id: string) => `https://www.youtube.com/watch?v=${id}`;
export const driveImage = (id: string) => `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w1600`;
export const driveLink = (id: string) => `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`;
