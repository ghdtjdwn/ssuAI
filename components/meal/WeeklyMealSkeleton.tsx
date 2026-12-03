import { Skeleton } from "@/components/ui/skeleton";

interface WeeklyMealSkeletonProps {
  dayCount?: number;
}

export function WeeklyMealSkeleton({ dayCount = 7 }: WeeklyMealSkeletonProps) {
  return (
    <div className="space-y-3 [container-type:inline-size]">
      <div className="flex gap-2 overflow-hidden [@container(min-width:36rem)]:grid [@container(min-width:36rem)]:grid-cols-5">
        {Array.from({ length: dayCount }).map((_, index) => (
          <Skeleton
            key={`skeleton-day-${index}`}
            className="h-[76px] w-[6.5rem] shrink-0 rounded-[12px] [@container(min-width:36rem)]:w-full"
          />
        ))}
      </div>
      <Skeleton className="h-36 w-full rounded-[12px]" />
    </div>
  );
}
