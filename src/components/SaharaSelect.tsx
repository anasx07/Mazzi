import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

export interface SaharaSelectOption<T extends string = string> {
  value: T;
  label: string;
  disabled?: boolean;
}

interface SaharaSelectProps<T extends string = string> {
  value: T;
  onChange: (value: T) => void;
  options: readonly SaharaSelectOption<T>[];
  placeholder?: string;
  ariaLabel?: string;
  align?: "left" | "right";
  variant?: "field" | "pill";
  fullWidth?: boolean;
  disabled?: boolean;
  className?: string;
  menuClassName?: string;
}

export function SaharaSelect<T extends string = string>({
  value,
  onChange,
  options,
  placeholder = "Select...",
  ariaLabel,
  align = "left",
  variant = "field",
  fullWidth = false,
  disabled = false,
  className = "",
  menuClassName = "",
}: SaharaSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const activeOption = options.find((opt) => opt.value === value);
  const displayLabel = activeOption?.label ?? placeholder;

  const triggerClasses =
    variant === "pill"
      ? "inline-flex items-center justify-between gap-2 bg-white/[0.06] hover:bg-white/[0.11] rounded-full px-3.5 py-1.5 text-xs font-medium text-zinc-200 hover:text-white outline-none transition-colors cursor-pointer"
      : "inline-flex items-center justify-between gap-2 bg-[#211D18] hover:bg-[#2A251E] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none ring-1 ring-white/10 focus:ring-[#F59E0B] transition-colors cursor-pointer";

  return (
    <div
      ref={rootRef}
      className={`relative ${fullWidth ? "w-full" : "inline-block"} ${className}`}
    >
      <button
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`${triggerClasses} ${fullWidth ? "w-full" : ""} ${
          open && variant === "field" ? "ring-[#F59E0B]" : ""
        } disabled:opacity-50 disabled:cursor-not-allowed`}
      >
        <span
          className={`truncate ${
            !activeOption && placeholder ? "text-zinc-400" : ""
          }`}
        >
          {displayLabel}
        </span>
        <ChevronDown
          size={13}
          className={`shrink-0 text-zinc-400 transition-transform duration-150 ${
            open ? "rotate-180 text-[#F59E0B]" : ""
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          className={`absolute ${
            align === "right" ? "right-0" : "left-0"
          } top-full mt-1.5 ${
            fullWidth ? "w-full min-w-[160px]" : "min-w-[192px]"
          } max-h-60 overflow-y-auto p-1.5 rounded-xl bg-[#1B1815] ring-1 ring-white/[0.1] shadow-2xl shadow-black/60 z-40 ${menuClassName}`}
        >
          {options.map((opt) => {
            const selected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={selected}
                disabled={opt.disabled}
                onClick={() => {
                  if (opt.disabled) return;
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer text-left disabled:opacity-40 disabled:cursor-not-allowed ${
                  selected
                    ? "bg-[#F59E0B]/15 text-[#F59E0B]"
                    : "text-zinc-200 hover:bg-white/[0.08] hover:text-white"
                }`}
              >
                <span className="truncate">{opt.label}</span>
                {selected && <Check size={13} className="shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
