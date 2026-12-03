// Follow-up questions offered after each answer. Chosen from the topic of the last
// exchange, without a model call, and only from what the agent can actually do.

interface Topic {
  pattern: RegExp;
  questions: string[];
}

const TOPICS: Topic[] = [
  {
    pattern: /도서관|좌석|열람실|자리|스터디존|라운지|리클라이너/,
    questions: [
      "지금 가장 여유 있는 열람실은 어디야?",
      "창가 자리로 추천해줘",
      "지하 1층 스터디존 자리 있어?",
      "내 좌석 예약 현황 보여줘",
      "자리 나면 바로 알려줘",
    ],
  },
  {
    pattern: /대출|반납|연체|빌린/,
    questions: ["대출 중인 책 반납일 알려줘", "연체된 책 있어?", "도서관 빈 자리 있어?"],
  },
  {
    pattern: /학식|식단|메뉴|식당|기숙사|점심|저녁/,
    questions: ["내일 학식은 뭐야?", "기숙사 식단도 알려줘", "이번 주 학식 메뉴 정리해줘"],
  },
  {
    pattern: /과제|마감|LMS|퀴즈|제출/i,
    questions: ["가장 급한 과제부터 알려줘", "이번 주 마감 일정 정리해줘", "제출 안 한 과제 있어?"],
  },
  {
    pattern: /졸업|학점|성적|이수|평점|GPA/i,
    questions: [
      "졸업까지 어떤 조건들이 남았어?",
      "이번 학기 성적 알려줘",
      "목표 평점 맞추려면 몇 점 받아야 해?",
    ],
  },
  {
    pattern: /시간표|수업|강의실|교시/,
    questions: ["오늘 수업 뭐 있어?", "내일 첫 수업 몇 시야?", "이번 학기 시간표 보여줘"],
  },
  {
    pattern: /공지|학사일정|장학|휴학|등록|채용/,
    questions: ["최근 장학 공지 보여줘", "이번 달 학사일정 알려줘", "휴학 신청 기간이 언제야?"],
  },
  {
    pattern: /시설|카페|매점|출력|복사|건물|위치/,
    questions: ["학교 안 카페 어디 있어?", "출력은 어디서 할 수 있어?"],
  },
];

const GENERAL = [
  "오늘 학식 뭐야?",
  "도서관 빈 자리 있어?",
  "이번 주 마감인 과제 있어?",
  "오늘 수업 뭐 있어?",
  "최근 공지 알려줘",
];

/**
 * Up to `limit` questions for the next turn: the topic of the last question first,
 * then the topic of the answer, then general ones. Questions already asked are skipped.
 */
export function followUpSuggestions(
  lastQuestion: string,
  lastAnswer: string,
  asked: readonly string[],
  limit = 4,
): string[] {
  const scored = TOPICS.map((topic, order) => ({
    topic,
    order,
    score: (topic.pattern.test(lastQuestion) ? 2 : 0) + (topic.pattern.test(lastAnswer) ? 1 : 0),
  }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.order - b.order);

  const seen = new Set(asked.map((q) => q.trim()));
  const picked: string[] = [];
  for (const question of [...scored.flatMap((entry) => entry.topic.questions), ...GENERAL]) {
    if (picked.length >= limit) break;
    if (seen.has(question)) continue;
    seen.add(question);
    picked.push(question);
  }
  return picked;
}
