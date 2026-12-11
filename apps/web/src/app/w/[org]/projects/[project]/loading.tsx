/** Shown while a project screen loads, under the already-rendered project header and tabs. */
export default function Loading() {
  return (
    <div className="space-y-4 py-6" aria-busy="true" role="status" aria-label="Loading">
      <div className="bg-surface h-20 animate-pulse rounded-lg" />
      <div className="bg-surface h-64 animate-pulse rounded-lg" />
    </div>
  );
}
