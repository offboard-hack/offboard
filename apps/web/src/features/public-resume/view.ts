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

export function resumeMonth(value: string) {
  const match = /^(\d{4})-(\d{2})/.exec(value);

  if (!match) return value;

  const month = months[Number(match[2]) - 1];

  return month ? `${month} ${match[1]}` : match[1];
}

export function resumePeriod(start: string | null, end: string | null, open: string) {
  const from = start ? resumeMonth(start) : "";
  const to = end ? resumeMonth(end) : open;

  return [from, to].filter(Boolean).join(" – ");
}

export function linkLabel(link: string) {
  return link.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
}

export function linkAddress(link: string) {
  if (/^https?:\/\//.test(link)) return link;

  return /^[a-z][a-z0-9+.-]*:/i.test(link) ? null : `https://${link}`;
}
