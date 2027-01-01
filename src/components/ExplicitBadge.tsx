export function ExplicitBadge({ className = "" }: { className?: string }) {
  return (
    <span
      title="Explicit"
      aria-label="Explicit"
      className={`inline-flex items-center justify-center w-[14px] h-[14px] rounded-[3px] bg-zinc-400/25 text-[9px] font-bold leading-none text-zinc-300 shrink-0 select-none ${className}`}
    >
      E
    </span>
  );
}
