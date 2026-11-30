import { SkeletonBar } from "../../../shared/ui/Skeleton";

// The two lines beside the Avatar have one height each, in the loaded header and in its skeleton, so nothing moves
// when the answer arrives: the name (`page-title`, 32px) and the email (`body`, 20px).
const NAME_LINE = "h-8";
const EMAIL_LINE = "h-5";
export const ROW = "flex items-center gap-4 pb-2";

/** One skeleton line at a loaded line's height: a pulsing bar, or just the space while the skeleton is still hidden. */
function Line({ height, width, show }: { height: string; width: string; show: boolean }) {
  return show ? <SkeletonBar className={`${height} ${width}`} /> : <span className={`block ${height}`} />;
}

/** The header's shape while `GET /me` loads: the Avatar circle (Bedrock's 72px `lg`) and two lines, at the loaded sizes. */
export function MeHeaderSkeleton({ showBars }: { showBars: boolean }) {
  return (
    <div aria-hidden="true" className={ROW}>
      <span className={`block size-18 shrink-0 rounded-full ${showBars ? "bg-text-muted/20 motion-safe:animate-pulse" : ""}`} />
      <div className="flex flex-1 flex-col">
        <Line height={NAME_LINE} width="w-1/2" show={showBars} />
        <Line height={EMAIL_LINE} width="w-2/3" show={showBars} />
      </div>
    </div>
  );
}
