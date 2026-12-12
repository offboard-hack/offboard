export type CronTime = {
  minute: number;
  hour: number;
  dayOfMonth: number;
  month: number;
  dayOfWeek: number;
};

type Bounds = readonly [min: number, max: number];

const fieldBounds: readonly Bounds[] = [
  [0, 59],
  [0, 23],
  [1, 31],
  [1, 12],
  [0, 7],
];

const single = /^\d{1,2}$/;
const span = /^(?:\*|(\d{1,2})-(\d{1,2}))(?:\/(\d{1,2}))?$/;

function fieldValues(field: string, [min, max]: Bounds) {
  const values = new Set<number>();

  for (const term of field.split(",")) {
    const match = span.exec(single.test(term) ? `${term}-${term}` : term);

    if (!match) return undefined;

    const from = Number(match[1] ?? min);
    const to = Number(match[2] ?? max);
    const step = Number(match[3] ?? 1);

    if (from < min || to > max || from > to || step < 1) return undefined;

    for (let value = from; value <= to; value += step) values.add(value);
  }

  return values;
}

export function cronMatcher(expression: string) {
  const fields = expression.trim().split(/\s+/);

  if (fields.length !== fieldBounds.length) return undefined;

  const sets = fields.flatMap((field, index) => fieldValues(field, fieldBounds[index]) ?? []);

  if (sets.length !== fieldBounds.length) return undefined;

  const [minutes, hours, days, months, weekdaysWithSeven] = sets;
  const weekdays = new Set([...weekdaysWithSeven].map((day) => day % 7));
  const anyDay = days.size === 31 || weekdays.size === 7;

  return (time: CronTime) => {
    const day = days.has(time.dayOfMonth);
    const weekday = weekdays.has(time.dayOfWeek);

    return (
      minutes.has(time.minute) &&
      hours.has(time.hour) &&
      months.has(time.month) &&
      (anyDay ? day && weekday : day || weekday)
    );
  };
}
