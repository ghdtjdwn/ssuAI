"use client";

import { Utensils } from "lucide-react";

import { getErrorStateDetails } from "@/components/shared/ErrorState";
import { useTodayMeal } from "@/hooks/useTodayMeal";
import { mealTypeLabel } from "@/lib/utils";

import { WidgetEmpty, WidgetError, WidgetFrame, WidgetSkeleton } from "./WidgetFrame";

export function TodayMealWidget() {
  const { data, error, isLoading, refetch } = useTodayMeal();
  const errorState = getErrorStateDetails(error);

  let body: React.ReactNode;
  if (isLoading) {
    body = <WidgetSkeleton lines={3} />;
  } else if (errorState) {
    body = <WidgetError onRetry={() => void refetch()} />;
  } else if (data) {
    const first = data.meals[0];
    const open = new Set(data.meals.map((m) => m.restaurant));
    const others = Math.max(0, open.size - 1);
    // A restaurant can close one corner and still serve meals; that is not a day off.
    const closed = [...new Set(data.closures.map((c) => c.restaurant))].filter((r) => !open.has(r));
    if (!first) {
      body = (
        <WidgetEmpty
          title="오늘 등록된 메뉴가 없어요"
          sub={closed.length > 0 ? `휴무: ${closed.join(", ")}` : undefined}
        />
      );
    } else {
      body = (
        <div>
          <div className="flex items-center gap-1.5">
            <span className="truncate text-[13.5px] font-bold text-foreground">
              {first.restaurant}
            </span>
            <span className="shrink-0 rounded-[6px] bg-warning-bg px-1.5 py-0.5 text-[10.5px] font-bold text-warning">
              {first.corner || mealTypeLabel(first.type)}
            </span>
          </div>
          <p className="mt-1.5 text-[12px] leading-relaxed text-muted-foreground">
            {first.menu.length > 0 ? first.menu.join(", ") : "메뉴 준비 중"}
          </p>
          {others > 0 || closed.length > 0 ? (
            <p className="mt-2 text-[11px] text-subtle">
              {others > 0 ? `그 외 ${others}곳 운영 중` : null}
              {others > 0 && closed.length > 0 ? " · " : null}
              {closed.length > 0 ? `휴무 ${closed.length}곳` : null}
            </p>
          ) : null}
        </div>
      );
    }
  } else {
    body = <WidgetSkeleton lines={3} />;
  }

  return (
    <WidgetFrame icon={Utensils} title="오늘 학식">
      {body}
    </WidgetFrame>
  );
}
