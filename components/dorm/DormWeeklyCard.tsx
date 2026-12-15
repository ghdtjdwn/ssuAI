"use client";

import { Building2 } from "lucide-react";

import { DormMealEmbed } from "@/components/dorm/DormMealEmbed";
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
        {blocked || errorState?.code === "CONNECTOR_TIMEOUT" ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              식단을 불러오지 못했어요. 기숙사 홈페이지에서 확인해 주세요.
            </p>
            <a
              href={DORM_MEAL_SOURCE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block text-sm font-medium text-primary underline-offset-4 hover:underline"
            >
              기숙사 홈페이지에서 식단 보기
            </a>
            {blocked ? <DormMealEmbed /> : null}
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
