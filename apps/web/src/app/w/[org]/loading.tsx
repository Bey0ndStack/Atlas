export default function Loading() {
  return (
    <div className="space-y-8" aria-busy="true" aria-label="Loading">
      <div className="border-line space-y-2 border-b pb-5">
        <div className="bg-surface h-7 w-56 animate-pulse rounded" />
        <div className="bg-surface h-4 w-80 animate-pulse rounded" />
      </div>
      <div className="bg-surface h-20 animate-pulse rounded-lg" />
      <div className="bg-surface h-64 animate-pulse rounded-lg" />
    </div>
  );
}
