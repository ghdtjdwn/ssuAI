import type { MetadataRoute } from "next";

import { SITE_URL } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", "/campus", "/library", "/academics", "/chat", "/privacy"].map((path) => ({
    url: new URL(path, SITE_URL).href,
  }));
}
