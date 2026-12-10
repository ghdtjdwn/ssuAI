"use client";

import { Building2 } from "lucide-react";

import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState, getErrorStateDetails } from "@/components/shared/ErrorState";
import { WeeklyMealSkeleton } from "@/components/meal/WeeklyMealSkeleton";
import { WeeklyMealStrip } from "@/components/meal/WeeklyMealStrip";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useDormWeeklyMeal } from "@/hooks/useDormWeeklyMeal";
import { DORM_MEAL_SOURCE_URL, isDormMealUnavailable } from "@/lib/api/dorm";
import { formatShortKoreanDate } from "@/lib/utils";

export function DormWeeklyCard() {
  const { data, error, isLoading, refetch } = useDormWeeklyMeal();
  const errorState = getErrorStateDetails(error);
  const blocked = isDormMealUnavailable(errorState?.code);
  const range = data ? `${formatShortKoreanDate(data.startDate)} - ${formatShortKoreanDate(data.endDate)}` : "이번 주";

  return (
    <Card className="h-full animate-fadeUp">
      <CardHeader className="flex-row items-center justify-between">
        <div className="flex min-w-0 items-center gap-2">
          <Building2 size={18} className="shrink-0 text-mint" aria-hidden="true" />
          <CardTitle>기숙사 주간 식단</CardTitle>
        </div>
        <span className="shrink-0 font-mono text-[11.5px] text-subtle">{range}</span>
      </CardHeader>
      <CardContent>
        {isLoading ? <WeeklyMealSkeleton /> : null}
        {blocked ? (
          <div className="space-y-3">
            <EmptyState
              icon={<Building2 className="h-6 w-6" aria-hidden="true" />}
              title="기숙사 식단은 현재 기숙사 홈페이지에서 직접 확인해 주세요"
              description="기숙사 홈페이지가 외부 서버의 접속을 제한하고 있어 식단을 불러오지 못하고 있습니다."
            />
            <a
              href={DORM_MEAL_SOURCE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block text-sm font-medium text-primary underline-offset-4 hover:underline"
            >
              기숙사 홈페이지에서 식단 보기
            </a>
          </div>
        ) : null}
        {errorState && !blocked ? (
          <ErrorState
            code={errorState.code}
            message={errorState.message}
            traceId={errorState.traceId}
            onRetry={() => void refetch()}
          />
        ) : null}
        {data && data.days.length > 0 ? (
          <WeeklyMealStrip
            days={data.days}
            emptyTitle="기숙사 식단이 없습니다"
            emptyDescription="이번 주 공개된 기숙사 메뉴가 아직 없습니다."
          />
        ) : null}
        {data && data.days.length === 0 ? (
          <EmptyState
            icon={<Building2 className="h-6 w-6" aria-hidden="true" />}
            title="기숙사 식단이 없습니다"
            description="이번 주 공개된 기숙사 메뉴가 아직 없습니다."
          />
        ) : null}
      </CardContent>
    </Card>
  );
}
