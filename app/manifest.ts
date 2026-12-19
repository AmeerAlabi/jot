import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "jot — just say it",
    short_name: "jot",
    description: "Self-checking AI bookkeeping for market traders.",
    start_url: "/",
    display: "standalone",
    background_color: "#FAF4E6",
    theme_color: "#12372A",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
