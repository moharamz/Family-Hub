"use client";

import { useEffect, useState } from "react";
import { driveImage, driveLink, youtubeEmbed, youtubeLink, youtubeThumb, type Media } from "@/lib/media";

/** Videos and pictures from links in a wall post. */
export function PostMedia({ media }: { media: Media[] }) {
  if (media.length === 0) return null;
  return (
    <div className="mt-2 space-y-2">
      {media.map((m, i) =>
        m.kind === "youtube" ? (
          <YouTube key={`y${i}${m.id}`} id={m.id} start={m.start} />
        ) : m.kind === "drive" ? (
          <DrivePicture key={`d${i}${m.id}`} id={m.id} />
        ) : (
          <GooglePhoto key={`g${i}${m.url}`} url={m.url} />
        ),
      )}
    </div>
  );
}

/** Shows the video's picture first; the player only loads when tapped. */
function YouTube({ id, start }: { id: string; start: number }) {
  const [playing, setPlaying] = useState(false);
  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-black">
      {playing ? (
        <iframe
          src={youtubeEmbed(id, start)}
          title="YouTube video"
          className="absolute inset-0 h-full w-full"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      ) : (
        <>
          <button type="button" onClick={() => setPlaying(true)} className="group absolute inset-0" aria-label="Play video">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={youtubeThumb(id)} alt="" loading="lazy" className="h-full w-full object-cover opacity-90 transition group-hover:opacity-100" />
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="flex h-14 w-20 items-center justify-center rounded-2xl bg-red-600 text-2xl text-white shadow-lg transition group-hover:scale-105">▶</span>
          </span>
          </button>
          <a
            href={youtubeLink(id)}
            target="_blank"
            rel="noopener noreferrer"
            className="absolute bottom-2 right-2 rounded-lg bg-black/60 px-2 py-1 text-xs font-medium text-white"
          >
            Open in YouTube ↗
          </a>
        </>
      )}
    </div>
  );
}

/** A picture from Google Drive. It must be shared as "Anyone with the link". */
function DrivePicture({ id }: { id: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <a href={driveLink(id)} target="_blank" rel="noopener noreferrer" className="block rounded-xl bg-slate-50 p-3 text-sm text-slate-600 ring-1 ring-slate-200">
        🖼️ Can’t show this Google Drive picture here. In Drive, set its sharing to <b>Anyone with the link</b>. <span className="text-indigo-600">Open in Drive ↗</span>
      </a>
    );
  }
  return (
    <a href={driveLink(id)} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-xl bg-slate-100">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={driveImage(id)} alt="Picture from Google Drive" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} className="max-h-[480px] w-full object-contain" />
    </a>
  );
}

/** A photo or album shared from Google Photos. FamOps's server finds the photo behind the link. */
function GooglePhoto({ url }: { url: string }) {
  const [state, setState] = useState<{ image: string } | "loading" | "failed">("loading");

  useEffect(() => {
    let live = true;
    fetch(`/api/photo?url=${encodeURIComponent(url)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: { image?: string }) => live && setState(d.image ? { image: d.image } : "failed"))
      .catch(() => live && setState("failed"));
    return () => {
      live = false;
    };
  }, [url]);

  if (state === "loading") return <div className="aspect-[4/3] w-full animate-pulse rounded-xl bg-slate-100" aria-label="Loading photo" />;
  if (state === "failed") {
    return (
      <a href={url} target="_blank" rel="noopener noreferrer" className="block rounded-xl bg-slate-50 p-3 text-sm text-slate-600 ring-1 ring-slate-200">
        🖼️ Can’t show this Google Photos link here. <span className="text-indigo-600">Open in Google Photos ↗</span>
      </a>
    );
  }
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-xl bg-slate-100">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={state.image} alt="Photo from Google Photos" loading="lazy" referrerPolicy="no-referrer" onError={() => setState("failed")} className="max-h-[480px] w-full object-contain" />
    </a>
  );
}
