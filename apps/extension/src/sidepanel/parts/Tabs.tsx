import { useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { cx, FOCUS } from "../../ui/cx";

export interface TabDef<T extends string> {
  id: T;
  label: string;
}

/** Tabs per the ARIA pattern: roving tabindex, arrow keys / Home / End move and select. */
export function Tabs<T extends string>({
  label,
  tabs,
  value,
  onChange,
  children,
}: {
  label: string;
  tabs: readonly TabDef<T>[];
  value: T;
  onChange: (id: T) => void;
  children: ReactNode;
}) {
  const base = useId();
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const idOf = (id: string) => `${base}-tab-${id}`;

  const onKeyDown = (e: KeyboardEvent) => {
    const at = tabs.findIndex((t) => t.id === value);
    let next: number;
    if (e.key === "ArrowRight") next = (at + 1) % tabs.length;
    else if (e.key === "ArrowLeft") next = (at - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabs.length - 1;
    else return;
    e.preventDefault();
    const target = tabs[next]!;
    onChange(target.id);
    refs.current[target.id]?.focus();
  };

  return (
    <div className="flex flex-col gap-4">
      <div
        role="tablist"
        aria-label={label}
        onKeyDown={onKeyDown}
        className="flex gap-1 border-b border-rule"
      >
        {tabs.map((t) => {
          const selected = t.id === value;
          return (
            <button
              key={t.id}
              ref={(el) => {
                refs.current[t.id] = el;
              }}
              type="button"
              role="tab"
              id={idOf(t.id)}
              aria-selected={selected}
              aria-controls={`${base}-panel`}
              tabIndex={selected ? 0 : -1}
              onClick={() => onChange(t.id)}
              className={cx(
                "min-h-touch flex-1 rounded-control border-b-2 px-2 font-ui text-sm font-semibold",
                FOCUS,
                selected
                  ? "border-ink text-ink"
                  : "border-transparent text-graphite hover:text-ink",
              )}
            >
              {t.label}
            </button>
          );
        })}
      </div>
      <div
        role="tabpanel"
        id={`${base}-panel`}
        aria-labelledby={idOf(value)}
        tabIndex={0}
        className={cx("flex flex-col gap-4 rounded-control", FOCUS)}
      >
        {children}
      </div>
    </div>
  );
}
