import { cn } from "@/shared/lib/utils";

const maxExtensionLength = 10;
const defaultTailStemChars = 7;
const minStemToSplit = 5;
const minStartChars = 3;
const noExtTailChars = 6;
const minNoExtToSplit = 10;

export function splitFileName(name: string) {
  const chars = Array.from(name);
  const lastDot = chars.lastIndexOf(".");
  const extLength = lastDot > 0 ? chars.length - lastDot : 0;

  if (extLength > 1 && extLength <= maxExtensionLength) {
    if (lastDot < minStemToSplit) return { start: name, end: "" };

    const tailStem = Math.min(defaultTailStemChars, lastDot - minStartChars);
    const splitAt = lastDot - tailStem;

    return {
      start: chars.slice(0, splitAt).join(""),
      end: chars.slice(splitAt).join(""),
    };
  }

  if (chars.length < minNoExtToSplit) return { start: name, end: "" };

  const splitAt = chars.length - noExtTailChars;

  return {
    start: chars.slice(0, splitAt).join(""),
    end: chars.slice(splitAt).join(""),
  };
}

export function FileName({ name, className }: { name: string; className?: string }) {
  const { start, end } = splitFileName(name);

  if (!end) {
    return (
      <span
        className={cn("inline-block max-w-full min-w-0 truncate align-bottom", className)}
        title={name}
      >
        {start}
      </span>
    );
  }

  return (
    <span
      className={cn(
        "inline-flex max-w-full min-w-0 items-baseline overflow-hidden align-bottom",
        className,
      )}
      title={name}
    >
      <span className="sr-only">{name}</span>
      <span aria-hidden="true" className="min-w-0 overflow-hidden text-ellipsis whitespace-pre">
        {start}
      </span>
      <span aria-hidden="true" className="shrink-0 whitespace-pre">
        {end}
      </span>
    </span>
  );
}
