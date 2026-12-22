import React, { useId } from "react";

export interface PillOption {
  id: string;
  label: string;
}

interface PillRowProps {
  title: string;
  options: PillOption[];
  hint?: string;
  /** Ids of the options in use. */
  selected: string[];
  /**
   * Called with the new selection. The last one can't be removed. Leave out
   * when there is nothing to choose: the pills only inform.
   */
  onChange?: (selected: string[]) => void;
}

const PILL = "rounded-full border px-3 py-1 text-xs leading-4 font-medium";
const ON = "border-background-ui bg-background-ui text-white";
const OFF = "border-line text-text";

/** A titled setting whose options are all visible; those in use are filled. */
export const PillRow: React.FC<PillRowProps> = ({
  title,
  options,
  selected,
  hint,
  onChange,
}) => {
  const titleId = useId();
  const isOn = (id: string) => selected.includes(id);
  // Rebuilt from the options, so the saved order never depends on the clicks.
  const toggled = (id: string) =>
    options.map((o) => o.id).filter((o) => (o === id ? !isOn(o) : isOn(o)));
  return (
    <section className="px-4 py-3">
      <div className="mb-2 flex items-baseline gap-2">
        <h2 id={titleId} className="text-sm font-medium">
          {title}
        </h2>
        {hint && <p className="text-xs text-ink-3">{hint}</p>}
      </div>
      {onChange ? (
        <div
          role="group"
          aria-labelledby={titleId}
          className="flex flex-wrap gap-1.5"
        >
          {options.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={isOn(id)}
              disabled={isOn(id) && toggled(id).length === 0}
              onClick={() => onChange(toggled(id))}
              className={`${PILL} cursor-pointer disabled:cursor-default transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-logo-primary ${
                isOn(id)
                  ? ON
                  : `${OFF} hover:border-logo-primary hover:bg-logo-primary/10`
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      ) : (
        <ul aria-labelledby={titleId} className="flex flex-wrap gap-1.5">
          {options.map(({ id, label }) => (
            <li
              key={id}
              aria-current={isOn(id)}
              className={`${PILL} ${isOn(id) ? ON : OFF}`}
            >
              {label}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};
