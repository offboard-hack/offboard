import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Input, InputCaption, InputError, InputField } from "./input";
import { Label } from "./label";

describe("Input", () => {
  it("renders a borderless pill input with 18px line-height, shadow surface, and outer focus ring", () => {
    const html = renderToStaticMarkup(<Input placeholder="Texto" />);

    expect(html).toContain('data-slot="input"');
    expect(html).not.toContain('data-slot="input-group"');
    expect(html).toContain("h-9");
    expect(html).toContain("rounded-full");
    expect(html).toContain("corner-smooth");
    expect(html).toContain("border-0");
    expect(html).toContain("leading-[18px]");
    expect(html).toContain("font-[380]");
    expect(html).toContain("shadow-[shadow:var(--input-shadow)]");
    expect(html).toContain("focus-visible:shadow-[shadow:var(--input-shadow-focus)]");
  });

  it("allows callers to opt out of the default shadow surface", () => {
    const html = renderToStaticMarkup(<Input className="bg-transparent shadow-none" />);

    expect(html).toContain("shadow-none");
    expect(html).not.toContain(" shadow-[shadow:var(--input-shadow)]");
  });

  it("centers leading and trailing 18px icons in the 36px input caps with 9px side padding and 6px gaps", () => {
    const html = renderToStaticMarkup(
      <Input
        leading={<svg data-testid="start" />}
        trailing={<svg data-testid="end" />}
        aria-invalid
      />,
    );

    expect(html).toContain('data-slot="input-group"');
    expect(html).toContain('data-slot="input-leading"');
    expect(html).toContain('data-slot="input-trailing"');
    expect(html).toContain("pl-[9px]");
    expect(html).toContain("pr-[9px]");
    expect(html).toContain("gap-1.5");
    expect(html).toContain("[&amp;_svg]:size-[18px]");
    expect(html).toContain('aria-invalid="true"');
  });

  it("uses standard text padding on sides without an icon", () => {
    const leadingOnly = renderToStaticMarkup(<Input leading={<svg />} />);
    const trailingOnly = renderToStaticMarkup(<Input trailing={<svg />} />);

    expect(leadingOnly).toContain("pl-[9px]");
    expect(leadingOnly).toContain("pr-3.5");
    expect(leadingOnly).not.toContain('data-slot="input-trailing"');

    expect(trailingOnly).toContain("pl-3.5");
    expect(trailingOnly).toContain("pr-[9px]");
    expect(trailingOnly).not.toContain('data-slot="input-leading"');
  });
});

describe("InputField", () => {
  it("indents label, caption, and error by 8px with 6px vertical gaps and quiet secondary text", () => {
    const html = renderToStaticMarkup(
      <InputField>
        <Label htmlFor="email">E-mail</Label>
        <Input id="email" type="email" />
        <InputCaption>Use seu e-mail corporativo.</InputCaption>
        <InputError>Informe um e-mail válido.</InputError>
      </InputField>,
    );

    expect(html).toContain('data-slot="input-field"');
    expect(html).toContain("gap-1.5");
    expect(html).toContain("[&amp;&gt;[data-slot=label]]:pl-2");
    expect(html).toContain("[&amp;&gt;[data-slot=label]]:font-[360]");
    expect(html).toContain('data-slot="input-caption"');
    expect(html).toContain("text-foreground/45");
    expect(html).toContain('data-slot="input-error"');
    expect(html).toContain('role="alert"');
  });
});
