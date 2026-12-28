import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const routes = ["", "/overview", "/data", "/reduction", "/scoring", "/comparison", "/diagnostics", "/stream", "/cases", "/budget", "/monitoring", "/roadmap", "/compliance"];
  return routes.map((route) => ({
    url: `http://127.0.0.1:3000${route}`,
    changeFrequency: "weekly",
    priority: route === "" ? 1 : 0.7,
  }));
}
