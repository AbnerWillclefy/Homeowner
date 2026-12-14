import { SkeletonBar, SkeletonCard, SkeletonTile } from "../../../shared/ui/Skeleton";

/** The shape of a Task card: a tile and two text bars, a why bar, and one or two 3rem button bars. */
function TaskCardSkeleton({ buttons, title, meta, why }: { buttons: 1 | 2; title: string; meta: string; why: string }) {
  return (
    <SkeletonCard data-skeleton="task" className="gap-4">
      <div className="flex items-center gap-4">
        <SkeletonTile className="size-10" />
        <div className="flex flex-1 flex-col gap-2">
          <SkeletonBar className={`h-4 ${title}`} />
          <SkeletonBar className={`h-3 ${meta}`} />
        </div>
      </div>
      <SkeletonBar className={`h-3 ${why}`} />
      <div className="flex gap-2">
        {Array.from({ length: buttons }, (_, i) => (
          <SkeletonBar key={i} className="h-12 flex-1 rounded-md" />
        ))}
      </div>
    </SkeletonCard>
  );
}

/**
 * What Today's Day Plan section shows while its first load runs, as the TodayLoading artboard draws it: the
 * "Suas tarefas" heading bar, then a Task card with two buttons and one with a single button.
 */
export function DayPlanSkeleton() {
  return (
    <div aria-hidden="true" data-testid="day-plan-skeleton" className="flex flex-col gap-4">
      <SkeletonBar className="mt-2 h-6 w-34 rounded-sm" />
      <TaskCardSkeleton buttons={2} title="w-3/5" meta="w-2/5" why="w-[85%]" />
      <TaskCardSkeleton buttons={1} title="w-1/2" meta="w-[35%]" why="w-[70%]" />
    </div>
  );
}

/** The checked-in hero card's box (9.5rem, a bare block as on the TodayLoading artboard) and the 16px the tab body leaves below it, so the card takes its place without moving the Task cards. */
export function HeroSkeleton() {
  return (
    <div aria-hidden="true" data-testid="hero-skeleton" className="mb-4">
      <SkeletonBar className="h-38 w-full rounded-xl" />
    </div>
  );
}
