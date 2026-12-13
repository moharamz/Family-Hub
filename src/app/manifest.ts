import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "FamOps",
    short_name: "FamOps",
    description: "Family operations: the family wall, pocket money, lists and the family calendar.",
    start_url: "/",
    display: "standalone",
    background_color: "#f8fafc",
    theme_color: "#4f46e5",
    icons: [
      { src: "/pwa/icon-192", sizes: "192x192", type: "image/png" },
      { src: "/pwa/icon-512", sizes: "512x512", type: "image/png" },
      { src: "/pwa/icon-512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
