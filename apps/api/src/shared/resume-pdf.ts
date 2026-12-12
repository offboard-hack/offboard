import { PDFDocument, type PDFFont, type PDFPage, type RGB, StandardFonts, rgb } from "pdf-lib";

export type PdfResume = {
  name: string;
  headline: string;
  summary: string;
  experiences: {
    company: string;
    role: string;
    start: string;
    end: string | null;
    bullets: string[];
  }[];
  education: { institution: string; degree: string; start: string | null; end: string | null }[];
  skills: string[];
  languages: { name: string; level: string | null }[];
  contact: {
    email: string | null;
    phone?: string | null;
    city?: string | null;
    links: string[];
  };
};

const pageWidth = 595.28;
const pageHeight = 841.89;
const margin = 50;
const contentWidth = pageWidth - 2 * margin;
const leading = 1.45;
const bodySize = 10;

const ink = rgb(0x1c / 255, 0x0f / 255, 0x2e / 255);
const muted = rgb(0x6b / 255, 0x64 / 255, 0x78 / 255);
const brand = rgb(0x7a / 255, 0x12 / 255, 0xd9 / 255);
const rule = rgb(0xe7 / 255, 0xe3 / 255, 0xee / 255);
const chip = rgb(0xf2 / 255, 0xef / 255, 0xf6 / 255);

const months = [
  "jan.",
  "fev.",
  "mar.",
  "abr.",
  "mai.",
  "jun.",
  "jul.",
  "ago.",
  "set.",
  "out.",
  "nov.",
  "dez.",
];

function month(value: string) {
  const match = /^(\d{4})-(\d{2})/.exec(value);

  if (!match) return value;

  const name = months[Number(match[2]) - 1];

  return name ? `${name} ${match[1]}` : match[1];
}

function period(start: string | null, end: string | null, open: string) {
  return [start ? month(start) : "", end ? month(end) : open].filter(Boolean).join(" – ");
}

function linkLabel(link: string) {
  return link.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
}

function filled(value: string | null | undefined): value is string {
  return value !== null && value !== undefined && value.trim() !== "";
}

type Measure = (text: string) => number;

function pack(items: string[], separator: string, measure: Measure, limit: number) {
  const packed: string[] = [];
  let used = 0;
  let tail = "";

  for (const item of items) {
    const joined = `${separator}${item}`;
    const head = joined.slice(0, 1);

    const next =
      packed.length === 0
        ? Number.POSITIVE_INFINITY
        : used + measure(joined) + measure(`${tail}${head}`) - measure(tail) - measure(head);

    if (next <= limit) {
      packed[packed.length - 1] += joined;
      used = next;
    } else {
      packed.push(item);
      used = measure(item);
    }

    tail = item.slice(-1);
  }

  return packed;
}

type Style = { font: PDFFont; size: number; color: RGB };

type Canvas = {
  document: PDFDocument;
  page: PDFPage;
  cursor: number;
  regular: PDFFont;
  bold: PDFFont;
  encodable: Set<string>;
};

function safe(canvas: Canvas, text: string) {
  return Array.from(text.normalize("NFC").replaceAll(/\s+/g, " "), (char) =>
    canvas.encodable.has(char) ? char : "?",
  ).join("");
}

function lines(canvas: Canvas, text: string, style: Style, limit: number) {
  const measure = (value: string) => style.font.widthOfTextAtSize(value, style.size);

  const words = safe(canvas, text)
    .split(" ")
    .filter(Boolean)
    .flatMap((word) =>
      measure(word) <= limit ? [word] : pack(Array.from(word), "", measure, limit),
    );

  return pack(words, " ", measure, limit);
}

function ensure(canvas: Canvas, height: number) {
  if (canvas.cursor - height >= margin) return;

  canvas.page = canvas.document.addPage([pageWidth, pageHeight]);
  canvas.cursor = pageHeight - margin;
}

function draw(canvas: Canvas, text: string, style: Style, x: number) {
  canvas.page.drawText(text, {
    x,
    y: canvas.cursor - style.size,
    size: style.size,
    font: style.font,
    color: style.color,
  });
}

function paragraph(canvas: Canvas, text: string, style: Style, indent = 0) {
  const height = style.size * leading;

  for (const line of lines(canvas, text, style, contentWidth - indent)) {
    ensure(canvas, height);
    draw(canvas, line, style, margin + indent);
    canvas.cursor -= height;
  }
}

function section(canvas: Canvas, title: string, render: () => void) {
  canvas.cursor -= 16;
  ensure(canvas, 60);
  canvas.page.drawLine({
    start: { x: margin, y: canvas.cursor },
    end: { x: pageWidth - margin, y: canvas.cursor },
    thickness: 0.75,
    color: rule,
  });
  canvas.cursor -= 16;
  draw(canvas, title.toUpperCase(), { font: canvas.bold, size: 8.5, color: brand }, margin);
  canvas.cursor -= 8.5 * leading + 6;
  render();
}

function entry(
  canvas: Canvas,
  title: string,
  detail: string,
  when: string,
  bullets: string[] = [],
) {
  const titleStyle = { font: canvas.bold, size: 10.5, color: ink };
  const detailStyle = { font: canvas.regular, size: 10.5, color: muted };
  const whenStyle = { font: canvas.regular, size: 9, color: muted };
  const height = titleStyle.size * leading;
  const shownWhen = filled(when) ? safe(canvas, when) : "";

  const whenWidth = Array.from(shownWhen).reduce(
    (sum, char) => sum + whenStyle.font.widthOfTextAtSize(char, whenStyle.size),
    0,
  );

  const room =
    shownWhen && whenWidth < contentWidth / 2 ? contentWidth - whenWidth - 16 : contentWidth;

  const head = filled(title) ? lines(canvas, title, titleStyle, room) : [];
  const suffix = filled(detail) ? ` · ${safe(canvas, detail.trim())}` : "";
  const last = head.at(-1) ?? "";

  const inline =
    suffix !== "" &&
    head.length > 0 &&
    titleStyle.font.widthOfTextAtSize(last, titleStyle.size) +
      detailStyle.font.widthOfTextAtSize(suffix, detailStyle.size) <=
      room;

  ensure(canvas, height * 2);

  if (shownWhen) {
    if (room === contentWidth) {
      paragraph(canvas, shownWhen, whenStyle);
    } else {
      canvas.page.drawText(shownWhen, {
        x: pageWidth - margin - whenWidth,
        y: canvas.cursor - titleStyle.size,
        size: whenStyle.size,
        font: whenStyle.font,
        color: whenStyle.color,
      });
    }
  }

  head.forEach((line, index) => {
    ensure(canvas, height);
    draw(canvas, line, titleStyle, margin);

    if (inline && index === head.length - 1) {
      draw(
        canvas,
        suffix,
        detailStyle,
        margin + titleStyle.font.widthOfTextAtSize(line, titleStyle.size),
      );
    }

    canvas.cursor -= height;
  });

  if (suffix !== "" && !inline) paragraph(canvas, detail.trim(), detailStyle);

  const bulletStyle = { font: canvas.regular, size: bodySize, color: ink };
  const bulletHeight = bodySize * leading;

  if (bullets.some(filled)) canvas.cursor -= 3;

  for (const bullet of bullets.filter(filled)) {
    lines(canvas, bullet, bulletStyle, contentWidth - 14).forEach((line, index) => {
      ensure(canvas, bulletHeight);

      if (index === 0) {
        canvas.page.drawCircle({
          x: margin + 4,
          y: canvas.cursor - bodySize * 0.65,
          size: 1.4,
          color: muted,
        });
      }

      draw(canvas, line, bulletStyle, margin + 14);
      canvas.cursor -= bulletHeight;
    });
    canvas.cursor -= 1.5;
  }
}

function chips(canvas: Canvas, items: string[]) {
  const style = { font: canvas.regular, size: 9, color: ink };
  const padding = 8;
  const height = 17;
  let x = margin;

  ensure(canvas, height);

  for (const item of items) {
    const text = safe(canvas, item.trim());
    const width = style.font.widthOfTextAtSize(text, style.size) + 2 * padding;

    if (width > contentWidth) {
      if (x > margin) canvas.cursor -= height + 6;
      x = margin;
      paragraph(canvas, text, style);
      continue;
    }

    if (x + width > pageWidth - margin) {
      canvas.cursor -= height + 6;
      x = margin;
      ensure(canvas, height);
    }

    const radius = height / 2;
    const top = canvas.cursor;

    canvas.page.drawSvgPath(
      `M ${radius} 0 H ${width - radius} A ${radius} ${radius} 0 0 1 ${width - radius} ${height} H ${radius} A ${radius} ${radius} 0 0 1 ${radius} 0 Z`,
      { x, y: top, color: chip },
    );
    canvas.page.drawText(text, {
      x: x + padding,
      y: top - height / 2 - style.size * 0.35,
      size: style.size,
      font: style.font,
      color: style.color,
    });
    x += width + 6;
  }

  if (x > margin) canvas.cursor -= height;
}

function inlinePairs(canvas: Canvas, pairs: { main: string; extra: string | null }[]) {
  const mainStyle = { font: canvas.regular, size: bodySize, color: ink };
  const extraStyle = { font: canvas.regular, size: bodySize, color: muted };
  const height = bodySize * leading;
  let x = margin;

  for (const pair of pairs) {
    const main = safe(canvas, pair.main.trim());
    const extra = filled(pair.extra) ? ` · ${safe(canvas, pair.extra.trim())}` : "";
    const mainWidth = mainStyle.font.widthOfTextAtSize(main, bodySize);
    const width = mainWidth + extraStyle.font.widthOfTextAtSize(extra, bodySize);

    if (width > contentWidth) {
      if (x > margin) canvas.cursor -= height;
      x = margin;
      paragraph(canvas, main, mainStyle);

      if (extra) paragraph(canvas, extra.slice(3), extraStyle);
      continue;
    }

    if (x > margin && x + width > pageWidth - margin) {
      canvas.cursor -= height;
      x = margin;
    }

    ensure(canvas, height);
    draw(canvas, main, mainStyle, x);

    if (extra) draw(canvas, extra, extraStyle, x + mainWidth);
    x += width + 20;
  }

  if (x > margin) canvas.cursor -= height;
}

async function createCanvas() {
  const document = await PDFDocument.create();
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);

  return {
    document,
    page: document.addPage([pageWidth, pageHeight]),
    cursor: pageHeight - margin,
    regular,
    bold,
    encodable: new Set(regular.getCharacterSet().map((code) => String.fromCodePoint(code))),
  } satisfies Canvas;
}

export async function renderResumePdf(resume: PdfResume) {
  const canvas = await createCanvas();
  const body = { font: canvas.regular, size: bodySize, color: ink };

  paragraph(canvas, resume.name, { font: canvas.bold, size: 24, color: ink });

  if (filled(resume.headline)) {
    canvas.cursor -= 2;
    paragraph(canvas, resume.headline, { font: canvas.regular, size: 12.5, color: muted });
  }

  const contact = [
    resume.contact.email,
    resume.contact.phone,
    resume.contact.city,
    ...resume.contact.links.map(linkLabel),
  ].filter(filled);

  if (contact.length > 0) {
    canvas.cursor -= 4;
    paragraph(canvas, contact.join(" · "), { font: canvas.regular, size: 9.5, color: ink });
  }

  if (filled(resume.summary)) {
    section(canvas, "Resumo", () => paragraph(canvas, resume.summary, body));
  }

  const experiences = resume.experiences.filter(
    (experience) => filled(experience.role) || filled(experience.company),
  );

  if (experiences.length > 0) {
    section(canvas, "Experiência", () =>
      experiences.forEach((experience, index) => {
        if (index > 0) canvas.cursor -= 8;
        entry(
          canvas,
          experience.role,
          experience.company,
          period(experience.start, experience.end, "atual"),
          experience.bullets,
        );
      }),
    );
  }

  const education = resume.education.filter(
    (item) => filled(item.degree) || filled(item.institution),
  );

  if (education.length > 0) {
    section(canvas, "Formação", () =>
      education.forEach((item, index) => {
        if (index > 0) canvas.cursor -= 4;
        entry(canvas, item.degree, item.institution, period(item.start, item.end, ""));
      }),
    );
  }

  const skills = resume.skills.filter(filled);

  if (skills.length > 0) section(canvas, "Competências", () => chips(canvas, skills));

  const languages = resume.languages.filter((language) => filled(language.name));

  if (languages.length > 0) {
    section(canvas, "Idiomas", () =>
      inlinePairs(
        canvas,
        languages.map((language) => ({ main: language.name, extra: language.level })),
      ),
    );
  }

  return canvas.document.save();
}

export async function renderLetterPdf(name: string, text: string) {
  const canvas = await createCanvas();
  const paragraphs = text.split(/\n\s*\n/).filter((item) => item.trim() !== "");

  paragraph(canvas, name, { font: canvas.bold, size: 14, color: ink });

  for (const item of paragraphs) {
    canvas.cursor -= 8;
    paragraph(canvas, item, { font: canvas.regular, size: bodySize, color: ink });
  }

  return canvas.document.save();
}

export function pdfAttachment(bytes: Uint8Array, filename: string, cacheControl: string) {
  return new Response(new Uint8Array(bytes), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="${filename}.pdf"`,
      "cache-control": cacheControl,
    },
  });
}
