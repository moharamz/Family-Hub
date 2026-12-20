import { googlePhotosLink } from "@/lib/media";

/**
 * /api/photo?url=<Google Photos share link> → { image, title }
 * Google Photos has no way to show a shared photo on another site, but its
 * share page names the photo's address (og:image). This reads that address.
 * Only Google Photos pages are ever fetched, and only Google's photo
 * addresses are returned.
 */
const ALLOWED_PAGES = new Set(["photos.app.goo.gl", "photos.google.com"]);
const MAX_HOPS = 4;

export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get("url") ?? "";
  let start: string | null = null;
  try {
    start = googlePhotosLink(new URL(raw));
  } catch {}
  if (!start) return Response.json({ error: "Not a Google Photos link" }, { status: 400 });

  let url = start;
  let page: Response | null = null;
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    const host = new URL(url).hostname;
    if (!ALLOWED_PAGES.has(host)) return Response.json({ error: "Unexpected address" }, { status: 400 });
    const res = await fetch(url, {
      redirect: "manual",
      headers: { "User-Agent": "Mozilla/5.0 (compatible; FamOps)", "Accept-Language": "en" },
      signal: AbortSignal.timeout(8000),
    });
    const next = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && next) {
      url = new URL(next, url).toString();
      continue;
    }
    page = res;
    break;
  }
  if (!page || !page.ok) return Response.json({ error: "Couldn’t open that Google Photos link" }, { status: 404 });

  const html = (await page.text()).slice(0, 4_000_000); // the photo address is near the end of a ~1 MB page
  const meta = (prop: string) =>
    html.match(new RegExp(`<meta[^>]+property="og:${prop}"[^>]+content="([^"]*)"`))?.[1]?.replaceAll("&amp;", "&") ?? null;

  const found = meta("image");
  let image: URL | null = null;
  try {
    image = found ? new URL(found) : null;
  } catch {}
  if (!image || image.protocol !== "https:" || !image.hostname.endsWith(".googleusercontent.com")) {
    return Response.json({ error: "No photo found at that link" }, { status: 404 });
  }

  // Ask for a bigger copy than the 600×315 preview the page names.
  const big = image.toString().replace(/=[^=/]*$/, "") + "=w1600";
  return Response.json(
    { image: big, title: meta("title") },
    { headers: { "Cache-Control": "private, max-age=86400", "X-Robots-Tag": "noindex" } },
  );
}
