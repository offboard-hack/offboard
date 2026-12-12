import { type ComponentProps, type ReactNode } from "react";
import { Input as InputPrimitive } from "@base-ui/react/input";
import { cn } from "@/shared/lib/utils";

const inputSurfaceClasses =
  "rounded-full corner-smooth border-0 bg-[var(--input-surface)] shadow-[shadow:var(--input-shadow)] transition-shadow duration-150 outline-none motion-reduce:transition-none";

type InputProps = ComponentProps<"input"> & {
  leading?: ReactNode;
  trailing?: ReactNode;
  containerClassName?: string;
};

function Input({ className, containerClassName, leading, trailing, type, ...props }: InputProps) {
  if (leading !== undefined || trailing !== undefined) {
    return (
      <div
        data-slot="input-group"
        className={cn(
          "flex h-9 w-full min-w-0 items-center gap-1.5 text-base leading-[18px] font-[380] text-foreground md:text-sm",
          leading !== undefined ? "pl-[9px]" : "pl-3.5",
          trailing !== undefined ? "pr-[9px]" : "pr-3.5",
          inputSurfaceClasses,
          "hover:not-has-[:disabled]:not-has-[:focus-visible]:shadow-[shadow:var(--input-shadow-hover)]",
          "has-[:focus-visible]:shadow-[shadow:var(--input-shadow-focus)]",
          "has-[[aria-invalid='true']]:shadow-[shadow:var(--input-shadow-invalid)]",
          "has-[[aria-invalid='true']:focus-visible]:shadow-[shadow:var(--input-shadow-invalid-focus)]",
          "has-[:disabled]:pointer-events-none has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50",
          containerClassName,
          className,
        )}
      >
        {leading !== undefined ? (
          <span
            data-slot="input-leading"
            className="pointer-events-none flex shrink-0 items-center justify-center text-foreground/45 [&_svg]:size-[18px]"
          >
            {leading}
          </span>
        ) : null}
        <InputPrimitive
          type={type}
          data-slot="input"
          className="h-full w-full min-w-0 flex-1 border-0 bg-transparent p-0 text-inherit leading-[18px] font-[380] text-foreground outline-none file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:font-[360] placeholder:text-foreground/38 disabled:cursor-not-allowed"
          {...props}
        />
        {trailing !== undefined ? (
          <span
            data-slot="input-trailing"
            className="flex shrink-0 items-center justify-center text-foreground/45 [&_svg]:size-[18px]"
          >
            {trailing}
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        "h-9 w-full min-w-0 px-3.5 py-1 text-base leading-[18px] font-[380] text-foreground md:text-sm",
        inputSurfaceClasses,
        "file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:font-[360] placeholder:text-foreground/38",
        "hover:not-disabled:not-focus-visible:shadow-[shadow:var(--input-shadow-hover)]",
        "focus-visible:shadow-[shadow:var(--input-shadow-focus)]",
        "aria-invalid:shadow-[shadow:var(--input-shadow-invalid)] aria-invalid:focus-visible:shadow-[shadow:var(--input-shadow-invalid-focus)]",
        "disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

function InputField({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="input-field"
      className={cn(
        "grid content-start gap-1.5 [&>[data-slot=input-caption]]:pl-2 [&>[data-slot=input-error]]:pl-2 [&>[data-slot=label]]:pl-2 [&>[data-slot=label]]:font-[360] [&>[data-slot=label]]:text-foreground/75",
        className,
      )}
      {...props}
    />
  );
}

function InputCaption({ className, ...props }: ComponentProps<"p">) {
  return (
    <p
      data-slot="input-caption"
      className={cn("text-xs leading-[18px] font-[360] text-foreground/45", className)}
      {...props}
    />
  );
}

function InputError({ className, ...props }: ComponentProps<"p">) {
  return (
    <p
      data-slot="input-error"
      role="alert"
      className={cn("text-xs leading-[18px] font-medium text-destructive", className)}
      {...props}
    />
  );
}

export { Input, InputCaption, InputError, InputField };

export type { InputProps };
