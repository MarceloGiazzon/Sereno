export type IconName =
  | "play"
  | "globe"
  | "copy"
  | "calendar"
  | "lock"
  | "chevron"
  | "check"
  | "info"
  | "arrow"
  | "contrast"
  | "grip"
  | "up"
  | "trash"
  | "plus"
  | "send"
  | "key"
  | "bell"
  | "share";

/** Usa um `<symbol>` do `IconSprite`. Sem `label` o ícone é decorativo (escondido de leitores de tela). */
export function Icon({
  name,
  label,
  className,
}: {
  name: IconName;
  label?: string;
  className?: string;
}) {
  return (
    <svg
      className={`icon${className ? ` ${className}` : ""}`}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <use href={`#i-${name}`} />
    </svg>
  );
}
