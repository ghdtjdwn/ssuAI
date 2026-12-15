import Link from "next/link";

export default function NotFound() {
  return (
    <section className="mx-auto max-w-md py-20 text-center">
      <h1 className="text-xl font-bold">페이지를 찾을 수 없어요</h1>
      <p className="mt-3 text-sm text-muted-foreground">주소가 바뀌었거나 잘못된 링크예요.</p>
      <Link href="/" className="mt-6 inline-block font-semibold text-primary underline">
        오늘의 대시보드로 돌아가기
      </Link>
    </section>
  );
}
