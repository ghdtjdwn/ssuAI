"use client";

export default function GlobalError() {
  return (
    <html lang="ko">
      <head><title>화면을 불러오지 못했어요 · ssuAI</title></head>
      <body>
        <main style={{ margin: "15vh auto", maxWidth: "26rem", padding: "1.5rem" }}>
          <h1>화면을 불러오지 못했어요</h1>
          <p>잠시 후 다시 시도해 주세요.</p>
          <button type="button" onClick={() => window.location.reload()}>새로고침</button>
        </main>
      </body>
    </html>
  );
}
