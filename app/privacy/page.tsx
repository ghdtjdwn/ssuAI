import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "개인정보 처리방침",
  description: "ssuAI가 처리하는 개인정보의 항목, 목적, 보유 기간과 국외 이전",
};

const NOTICE_DATE = "2026년 12월 28일";
const EFFECTIVE_DATE = "2027년 1월 4일";
const CONTACT_EMAIL = "seongjuice999@gmail.com";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-[15px] font-bold text-foreground">{title}</h2>
      <div className="space-y-2 text-[13.5px] leading-relaxed text-muted-foreground">{children}</div>
    </section>
  );
}

function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <div className="overflow-x-auto rounded-control border border-border">
      <table className="w-full min-w-[560px] border-collapse text-left text-[13px]">
        <thead className="bg-muted/60 text-foreground">
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className="px-3 py-2 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row[0]} className="border-t border-border align-top">
              {row.map((cell, i) => (
                <td key={i} className="px-3 py-2">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function PrivacyPage() {
  return (
    <article className="mx-auto max-w-3xl space-y-8 pb-6">
      <header className="space-y-2">
        <h1 className="text-[22px] font-extrabold text-foreground">개인정보 처리방침</h1>
        <p className="text-[13.5px] leading-relaxed text-muted-foreground">
          ssuAI(이하 &ldquo;서비스&rdquo;)는 「개인정보 보호법」에 따라 이용자의 개인정보를 다음과 같이
          처리합니다. 서비스는 숭실대학교가 운영하지 않는 비공식 서비스입니다.
        </p>
        <p className="text-[12.5px] text-subtle">
          공고일: {NOTICE_DATE} · 시행일: {EFFECTIVE_DATE} (바뀌는 내용은 8번 항목에 있습니다)
        </p>
      </header>

      <Section title="1. 처리하는 개인정보 항목">
        <Table
          head={["구분", "항목", "수집 방법"]}
          rows={[
            [
              "회원 정보",
              "학번, 이름, 학과(전공), 학적 상태, 최근 로그인 일시",
              "u-SAINT 통합 로그인 시 학교 시스템에서 전달",
            ],
            [
              "학교 시스템 연결 정보",
              "u-SAINT·LMS·도서관 로그인 세션(암호화 저장), LMS Canvas 로그인 세션",
              "이용자가 해당 시스템에 로그인할 때",
            ],
            [
              "접속 기록",
              "학번, 이름, 학과, 접속 일시, 이용한 기능, 처리 결과, 처리 시간, 접속 지역(국가·도시)과 통신사, IP 주소 앞부분, 기기·브라우저·접속 프로그램 정보",
              "서비스 이용 시 자동 생성",
            ],
            [
              "AI 챗봇",
              "질문과 답변 내용(학사·LMS 정보를 조회한 대화는 내용 제외), 이용량(대화 횟수, 사용량, 비용)",
              "챗봇 이용 시",
            ],
            [
              "실행 요청 기록",
              "좌석 예약·취소·변경, 도서관 대기 예약, LMS 강의자료 내보내기 요청의 종류와 대상(좌석, 원하는 층·열람실, 자료 목록), 처리 결과, 일시",
              "이용자가 요청하거나 승인할 때",
            ],
          ]}
        />
        <p>
          챗봇은 이어서 볼 수 있도록 가장 최근 대화를 이용자의 브라우저에도 저장합니다. 질문과 답변을 합해 최대
          100개이며, 성적처럼 조회 결과가 담긴 답변도 포함됩니다. 로그아웃하거나 &lsquo;새 대화&rsquo;를 누르면
          지워집니다. 여러 사람이 쓰는 기기에서는 이용을 마친 뒤 꼭 로그아웃해 주세요.
        </p>
        <p>다음 정보는 서버에 저장하지 않습니다.</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>학교 시스템 비밀번호. 로그인할 때 일시적으로만 사용합니다.</li>
          <li>
            성적, 수강 내역, 졸업 요건, 채플, 장학, 학적 등 학사 정보와 LMS 정보(강의자료, 과제·점수, 공지,
            강의계획서). 조회 결과를 계속 저장하지 않습니다. 다만 같은 내용을 빠르게 다시 보여 주려고 서버
            메모리나 임시 파일에 잠시 보관하고, 시간이 지나면 지웁니다. 성적·채플·장학·졸업 요건과
            시간표는 약 1시간, LMS 정보는 약 30분, 내려받기용 강의자료 묶음 파일은 약 20분입니다(정리 작업이
            몇 분 간격으로 돌아 조금 더 남을 수 있습니다). 학사·LMS 정보를 조회한 챗봇 대화는 1년 보관
            기록에 내용을 남기지 않고 이용 일시와 이용한 기능만 남깁니다. 이어지는 질문에 답하기 위한 30일
            대화 기록에는 질문 문장만 남고, 조회 결과와 답변은 남기지 않습니다.
          </li>
          <li>IP 주소 전체. 지역 확인에 사용한 뒤 앞부분만 남깁니다.</li>
          <li>다른 이용자의 정보.</li>
        </ul>
      </Section>

      <Section title="2. 처리 목적">
        <ul className="list-disc space-y-1 pl-5">
          <li>서비스 제공: 로그인, 학교 시스템 정보 조회, AI 챗봇 답변 제공</li>
          <li>부정 이용 방지와 보안: 비정상 접근 탐지, 장애 대응</li>
          <li>이용 통계와 서비스 개선</li>
          <li>AI 이용량 관리: 이용 한도 적용, 비용 관리</li>
        </ul>
      </Section>

      <Section title="3. 보유 기간">
        <Table
          head={["항목", "보유 기간"]}
          rows={[
            ["회원 정보", "회원 탈퇴 시까지"],
            [
              "학교 시스템 연결 정보",
              "u-SAINT·LMS는 마지막으로 갱신된 뒤 7일(로그아웃해도 이 기간이 끝날 때 삭제), 도서관은 연결 해제 시 또는 7일",
            ],
            ["접속 기록", "1년"],
            ["AI 챗봇 질문·답변", "1년(이어지는 질문을 위한 대화 기록은 30일)"],
            ["AI 이용량", "90일"],
            ["실행 요청 기록(좌석 예약·취소·변경, 대기 예약, LMS 강의자료 내보내기)", "180일"],
            ["도서관 대기 예약 요청(대기 조건과 진행 상태)", "요청한 뒤 30일(진행 중인 대기는 끝날 때까지)"],
            ["LMS 강의자료 내보내기 작업 기록", "요청한 뒤 30일(내려받기용 파일은 만든 뒤 약 20분이 지나면 삭제)"],
          ]}
        />
        <p>보유 기간이 지난 개인정보는 자동으로 삭제합니다. 장애 복구용 백업에는 최대 7일 더 남을 수 있습니다.</p>
      </Section>

      <Section title="4. 처리 위탁과 국외 이전">
        <p>서비스 운영을 위해 다음 업체에 처리를 맡기며, 일부는 국외에서 처리됩니다.</p>
        <Table
          head={["받는 자", "국가", "이전 항목", "목적", "보유 기간"]}
          rows={[
            [
              "Grafana Labs (Grafana Cloud)",
              "일본",
              "접속 기록(가명 식별자 기준, 학번·이름 제외), 서비스 지표",
              "운영 모니터링",
              "14일",
            ],
            ["Vercel Inc.", "미국", "웹 요청 정보(접속 지역 포함)", "웹 서비스 호스팅", "Vercel 정책에 따름"],
            [
              "Anthropic PBC",
              "미국",
              "AI 챗봇 질문·대화 내용(답변 생성에 필요한 조회 결과 포함)",
              "답변 생성",
              "Anthropic 정책에 따름",
            ],
            [
              "Google LLC (Gemini API)",
              "미국",
              "학사 규정을 찾을 때의 검색 문장(계정 정보는 붙이지 않으며, 문장에 직접 적은 내용은 그대로 전송)",
              "학사 규정 검색(문장의 의미를 계산)",
              "Google 정책에 따름",
            ],
            [
              "jsDelivr (글꼴 전송망)",
              "국외(전송망 서버 위치에 따름)",
              "글꼴 파일을 받을 때의 IP 주소와 브라우저 정보",
              "웹 글꼴 제공",
              "jsDelivr 정책에 따름",
            ],
            [
              "Oracle Corporation (Oracle Cloud)",
              "대한민국",
              "서비스 서버와 데이터베이스에 저장되는 위 개인정보 전체",
              "서버·데이터베이스 운영",
              "위 3. 보유 기간과 같음",
            ],
            [
              "Discord Inc.",
              "미국",
              "이용량 경고(가명 식별자, 이용량 수치)",
              "운영자 알림",
              "Discord 정책에 따름",
            ],
          ]}
        />
        <ul className="list-disc space-y-1 pl-5">
          <li>이전 시기와 방법: 서비스 이용 시 네트워크를 통해 수시로 전송합니다.</li>
          <li>서비스 서버는 국내(Oracle Cloud 춘천 리전)에 있습니다.</li>
          <li>
            학번·이름이 포함된 접속 기록은 국내 서버에만 보관하며 국외로 이전하지 않습니다. 국외로는 가명
            식별자 기준의 기록만 보냅니다.
          </li>
          <li>
            ChatGPT, Claude 같은 외부 AI 도구를 직접 연결하면(MCP), 그 도구가 요청한 정보(성적, 시간표, LMS,
            도서관 등)를 그 AI 도구에 돌려줍니다. 이 정보는 그 도구를 운영하는 회사가 그 회사의 약관과
            방침에 따라 처리합니다. 연결은 만든 뒤 최대 7일 유지되며, 그 AI 도구에서 연결 해제 도구
            (logout_all 등)를 실행하면 바로 끝낼 수 있습니다.
          </li>
        </ul>
      </Section>

      <Section title="5. 이용자의 권리">
        <p>
          이용자는 언제든지 자신의 개인정보 열람, 정정, 삭제, 처리 정지를 요구할 수 있습니다. 아래 연락처로
          요청하면 지체 없이 처리합니다.
        </p>
        <p>
          로그아웃과 도서관 연결 해제는 서비스 연결 화면에서 직접 할 수 있습니다. 회원 정보와 기록을 직접
          지우거나 회원 탈퇴를 하는 화면은 없으니, 아래 이메일로 요청해 주세요.
        </p>
      </Section>

      <Section title="6. 안전성 확보 조치">
        <ul className="list-disc space-y-1 pl-5">
          <li>학교 시스템 세션은 암호화하여 저장합니다.</li>
          <li>서버와 데이터베이스는 외부에서 직접 접근할 수 없게 운영합니다.</li>
          <li>운영자만 개인정보에 접근할 수 있게 접근을 통제합니다.</li>
        </ul>
      </Section>

      <Section title="7. 개인정보 보호책임자와 문의">
        <p>
          서비스 운영자 ·{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className="font-medium text-primary underline underline-offset-2" rel="noreferrer">
            {CONTACT_EMAIL}
          </a>
        </p>
        <p>열람·정정·삭제·처리 정지나 회원 탈퇴 요청은 위 이메일로 보내 주세요. 첫 메일에는 요청 유형만 적어 주세요. 비밀번호나 인증 코드는 보내지 마세요.</p>
      </Section>

      <Section title="8. 변경">
        <p>이 방침이 바뀌면 시행 7일 전에 서비스 화면으로 알립니다.</p>
        <p>
          2027년 1월 4일부터 챗봇 대화를 브라우저에 저장한다는 설명을 1번 항목에 넣습니다. 이전 방침에 빠져 있던
          설명을 더한 것이며, 저장하는 방식은 바뀌지 않았습니다.
        </p>
        <p>
          2026년 12월 17일에 성적·채플·장학·졸업 요건의 조회 결과를 임시로 보관하는 시간을 약 10분에서 약 1시간으로
          늘렸습니다. 이 변경은 7일 전에 미리 알리지 못하고 시행 당일에 안내했습니다. 시간표는 기존과 같이 약 1시간 보관합니다.
        </p>
      </Section>

      <p className="text-[12px] text-subtle">
        접속 지역 확인:{" "}
        <a href="https://db-ip.com" className="underline underline-offset-2" rel="noreferrer">
          IP Geolocation by DB-IP
        </a>{" "}
        (CC BY 4.0)
      </p>
    </article>
  );
}
