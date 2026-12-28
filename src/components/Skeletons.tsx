function Shimmer({ className = "" }: { className?: string }) {
  return <div className={`mazzi-shimmer rounded-xl ${className}`} />;
}

export function StatsViewSkeleton() {
  return (
    <div className="space-y-6" aria-label="Loading stats">
      {/* Hero Bento Grid */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <div className="md:col-span-2 rounded-2xl bg-[#1B1815] ring-1 ring-white/[0.06] p-5 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-2 flex-1">
              <Shimmer className="h-6 w-44 rounded-lg" />
              <Shimmer className="h-3.5 w-36 rounded-md" />
            </div>
            <Shimmer className="h-6 w-20 rounded-full" />
          </div>
          <div className="grid grid-cols-3 gap-3 pt-3 border-t border-white/[0.06]">
            {[0, 1, 2].map((i) => (
              <div key={i} className="space-y-2">
                <Shimmer className="h-3 w-20 rounded-md" />
                <Shimmer className="h-6 w-16 rounded-lg" />
              </div>
            ))}
          </div>
        </div>
        {[0, 1].map((i) => (
          <div
            key={i}
            className="rounded-2xl bg-[#1B1815] ring-1 ring-white/[0.06] p-5 flex flex-col justify-between gap-4"
          >
            <Shimmer className="h-4 w-28 rounded-md" />
            <div className="space-y-2">
              <Shimmer className="h-8 w-24 rounded-lg" />
              <Shimmer className="h-3 w-32 rounded-md" />
            </div>
          </div>
        ))}
      </div>

      {/* Charts + Top Lists */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {[0, 1].map((i) => (
          <div
            key={i}
            className="rounded-2xl bg-[#1B1815] ring-1 ring-white/[0.06] p-5 space-y-4"
          >
            <Shimmer className="h-4 w-32 rounded-md" />
            <div className="space-y-3">
              {[0, 1, 2, 3, 4].map((r) => (
                <div key={r} className="flex items-center gap-3">
                  <Shimmer className="w-10 h-10 rounded-lg shrink-0" />
                  <div className="flex-1 space-y-1.5">
                    <Shimmer className="h-3.5 w-3/4 rounded-md" />
                    <Shimmer className="h-3 w-1/2 rounded-md" />
                  </div>
                  <Shimmer className="h-4 w-10 rounded-md" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function PeopleViewSkeleton() {
  return (
    <div className="space-y-6" aria-label="Loading community">
      {/* Profile Editor Card */}
      <div className="rounded-2xl bg-[#1B1815] ring-1 ring-white/[0.06] p-5 flex flex-col md:flex-row items-start md:items-center gap-5">
        <Shimmer className="w-16 h-16 rounded-full shrink-0" />
        <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-3 w-full">
          <Shimmer className="h-10 w-full rounded-lg" />
          <Shimmer className="h-10 w-full rounded-lg" />
          <div className="sm:col-span-2 grid grid-cols-3 gap-2">
            <Shimmer className="h-9 w-full rounded-lg" />
            <Shimmer className="h-9 w-full rounded-lg" />
            <Shimmer className="h-9 w-full rounded-lg" />
          </div>
        </div>
        <Shimmer className="h-9 w-28 rounded-full shrink-0" />
      </div>

      {/* Members Grid */}
      <div className="space-y-3">
        <Shimmer className="h-5 w-32 rounded-md" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="rounded-2xl bg-[#1B1815] ring-1 ring-white/[0.06] p-4 space-y-3"
            >
              <div className="flex items-center gap-3">
                <Shimmer className="w-11 h-11 rounded-full shrink-0" />
                <div className="flex-1 space-y-1.5">
                  <Shimmer className="h-4 w-28 rounded-md" />
                  <Shimmer className="h-3 w-40 rounded-md" />
                </div>
              </div>
              <div className="flex items-center justify-between pt-1">
                <Shimmer className="h-3 w-24 rounded-md" />
                <Shimmer className="h-7 w-20 rounded-full" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function UserProfileViewSkeleton() {
  return (
    <div
      className="p-6 max-w-6xl mx-auto flex flex-col gap-6 pb-16"
      aria-label="Loading profile"
    >
      <Shimmer className="h-4 w-36 rounded-md" />
      <div className="rounded-2xl bg-[#1B1815] ring-1 ring-white/[0.06] p-6 flex flex-col sm:flex-row items-start sm:items-center gap-5">
        <Shimmer className="w-24 h-24 rounded-full shrink-0" />
        <div className="flex-1 space-y-3 w-full">
          <Shimmer className="h-7 w-48 rounded-lg" />
          <Shimmer className="h-4 w-72 max-w-full rounded-md" />
          <div className="flex gap-3 pt-1">
            <Shimmer className="h-3.5 w-24 rounded-md" />
            <Shimmer className="h-3.5 w-24 rounded-md" />
            <Shimmer className="h-3.5 w-24 rounded-md" />
          </div>
        </div>
        <Shimmer className="h-9 w-24 rounded-full shrink-0" />
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="rounded-xl bg-[#1B1815] ring-1 ring-white/[0.06] p-3 space-y-3"
          >
            <Shimmer className="aspect-square w-full rounded-lg" />
            <Shimmer className="h-4 w-3/4 rounded-md" />
            <Shimmer className="h-3 w-1/2 rounded-md" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function ArtistViewSkeleton() {
  return (
    <div className="min-h-full pb-12" aria-label="Loading artist">
      <div className="px-6 pt-10 pb-6 flex flex-col sm:flex-row items-start sm:items-end gap-6">
        <Shimmer className="w-44 h-44 rounded-full shrink-0" />
        <div className="space-y-3 flex-1 pb-2">
          <Shimmer className="h-3.5 w-20 rounded-md" />
          <Shimmer className="h-12 w-64 max-w-full rounded-xl" />
          <Shimmer className="h-4 w-40 rounded-md" />
        </div>
      </div>
      <div className="px-6 py-4 flex items-center gap-3">
        <Shimmer className="w-14 h-14 rounded-full" />
        <Shimmer className="h-9 w-24 rounded-full" />
        <Shimmer className="h-9 w-24 rounded-full" />
      </div>
      <div className="px-6 pt-2">
        <TrackRowsSkeleton count={8} />
      </div>
    </div>
  );
}

export function TrackRowsSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="space-y-1.5" aria-label="Loading tracks">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="flex items-center gap-3.5 px-3 py-2 rounded-lg"
        >
          <Shimmer className="w-5 h-4 rounded-sm shrink-0" />
          <Shimmer className="w-10 h-10 rounded-md shrink-0" />
          <div className="flex-1 min-w-0 space-y-1.5">
            <Shimmer className="h-3.5 w-2/5 max-w-[260px] rounded-md" />
            <Shimmer className="h-3 w-1/4 max-w-[160px] rounded-md" />
          </div>
          <Shimmer className="hidden md:block h-3.5 w-28 rounded-md" />
          <Shimmer className="h-3.5 w-10 rounded-md shrink-0" />
        </div>
      ))}
    </div>
  );
}

export function SearchViewSkeleton() {
  return (
    <div className="space-y-8" aria-label="Searching">
      <div className="grid grid-cols-1 lg:grid-cols-[340px_minmax(0,1fr)] gap-6">
        <div className="space-y-3">
          <Shimmer className="h-6 w-28 rounded-md" />
          <div className="p-5 rounded-xl bg-[#1B1815] space-y-4 h-[236px]">
            <Shimmer className="w-24 h-24 rounded-lg" />
            <div className="space-y-2 pt-4">
              <Shimmer className="h-7 w-3/4 rounded-md" />
              <Shimmer className="h-4 w-1/2 rounded-md" />
            </div>
          </div>
        </div>
        <div className="space-y-3">
          <Shimmer className="h-6 w-20 rounded-md" />
          <TrackRowsSkeleton count={5} />
        </div>
      </div>
      <div className="space-y-3">
        <Shimmer className="h-6 w-24 rounded-md" />
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="p-3 rounded-xl bg-[#1B1815] space-y-2.5">
              <Shimmer className="w-full aspect-square rounded-full" />
              <Shimmer className="h-3.5 w-3/4 rounded-md" />
              <Shimmer className="h-3 w-1/2 rounded-md" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
