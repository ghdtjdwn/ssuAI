import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ssuAI · 숭실대 캠퍼스 어시스턴트",
    short_name: "ssuAI",
    description: "학식, 도서관, 학사 정보를 모아 보는 숭실대 비공식 서비스",
    lang: "ko",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#0b4da2",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
