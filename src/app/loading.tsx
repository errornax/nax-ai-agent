import { Skeleton, SkeletonTable } from "@/components/ui/Skeleton";

/**
 * Route-level loading skeleton. Mirrors the shape of the overview page so the
 * transition into loaded content does not shift the layout.
 */
export default function Loading() {
  return (
    <div>
      <div className="mb-6 space-y-2">
        <Skeleton variant="title" width="12rem" />
        <Skeleton width="24rem" />
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="nx-panel p-4">
            <Skeleton width="45%" className="mb-3" />
            <Skeleton variant="title" width="60%" />
          </div>
        ))}
      </div>

      <div className="nx-panel">
        <SkeletonTable rows={6} columns={4} />
      </div>
    </div>
  );
}
