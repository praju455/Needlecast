import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Needlecast",
    short_name: "Needlecast",
    description: "Hybrid classical and quantum credit-card fraud detection research workspace.",
    start_url: "/",
    display: "standalone",
    background_color: "#06090c",
    theme_color: "#2dd4bf",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
