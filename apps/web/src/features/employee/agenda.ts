import { brazilTimezone } from "@offboard/employee";
import { addDays, startOfWeek } from "date-fns";
import type { CareerInterview } from "@/entities/career";
import type { EmployeeJourney } from "@/entities/employee";

export type AgendaItem = {
  id: string;
  kind: "interview" | "task";
  day: string;
  time: string;
  title: string;
  detail: string;
  done: boolean;
  interviewId: string | null;
};

const modeLabels = { video: "Vídeo", in_person: "Presencial", phone: "Telefone" } as const;

const dayParts = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: brazilTimezone,
});

function pad(value: number) {
  return String(value).padStart(2, "0");
}

export function dayKey(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function agendaWeek(date: Date) {
  const start = startOfWeek(date, { weekStartsOn: 0 });
  const days = Array.from({ length: 7 }, (_, index) => addDays(start, index));

  return { days, from: dayKey(start), to: dayKey(days[6]) };
}

function interviewItem(interview: CareerInterview) {
  const parts = Object.fromEntries(
    dayParts.formatToParts(new Date(interview.startsAt)).map(({ type, value }) => [type, value]),
  );

  return {
    id: `interview-${interview.id}`,
    kind: "interview",
    day: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
    title: `Entrevista: ${interview.job.title}`,
    detail: `${interview.job.company} · ${modeLabels[interview.mode]} · com ${interview.with}`,
    done: false,
    interviewId: interview.id,
  } satisfies AgendaItem;
}

function taskItems(checklist: EmployeeJourney["checklist"]) {
  return checklist.flatMap((task) =>
    task.dueDate
      ? [
          {
            id: `task-${task.id}`,
            kind: "task" as const,
            day: task.dueDate,
            time: task.dueTime ?? "",
            title: task.title,
            detail: task.description ?? "",
            done: task.status === "done",
            interviewId: null,
          },
        ]
      : [],
  );
}

function byTime(a: AgendaItem, b: AgendaItem) {
  if (a.time === b.time) return a.title.localeCompare(b.title, "pt-BR");

  return a.time.localeCompare(b.time);
}

export function agendaItems(
  checklist: EmployeeJourney["checklist"],
  interviews: CareerInterview[],
) {
  return [...taskItems(checklist), ...interviews.map(interviewItem)].sort(byTime);
}

export function agendaDays(days: Date[], items: AgendaItem[]) {
  return days.map((date) => {
    const key = dayKey(date);

    return { date, key, items: items.filter((item) => item.day === key) };
  });
}

export function parseDay(day: string) {
  return new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8)));
}
