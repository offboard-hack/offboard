import ArrowLeft01Icon from "@hugeicons/core-free-icons/ArrowLeft01Icon";
import ArrowRight01Icon from "@hugeicons/core-free-icons/ArrowRight01Icon";
import Calendar01Icon from "@hugeicons/core-free-icons/Calendar01Icon";
import CheckListIcon from "@hugeicons/core-free-icons/CheckListIcon";
import { HugeiconsIcon } from "@hugeicons/react";
import { useQuery } from "@tanstack/react-query";
import { addWeeks } from "date-fns";
import { useState } from "react";
import { careerInterviewsQuery, useRemoveInterview } from "@/entities/career";
import type { EmployeeAccount, EmployeeJourney } from "@/entities/employee";
import { todayAtWorkspace } from "@/entities/offboarding";
import { Badge } from "@/shared/ui/shadcn/badge";
import { Button } from "@/shared/ui/shadcn/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/shared/ui/shadcn/card";
import { Item, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/shared/ui/shadcn/item";
import { ToggleGroup, ToggleGroupItem } from "@/shared/ui/shadcn/toggle-group";
import { agendaDays, agendaItems, agendaWeek, parseDay } from "./agenda";
import { EmployeeError } from "./ui";

const weekLabel = new Intl.DateTimeFormat("pt-BR", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

const weekday = new Intl.DateTimeFormat("pt-BR", { weekday: "short" });

const dayLabel = new Intl.DateTimeFormat("pt-BR", {
  weekday: "long",
  day: "numeric",
  month: "long",
});

export function EmployeeAgenda({
  account,
  journey,
}: {
  account: EmployeeAccount;
  journey: EmployeeJourney;
}) {
  const today = todayAtWorkspace();
  const [week, setWeek] = useState(() => parseDay(today));
  const [selected, setSelected] = useState<string | null>(null);
  const { days, from, to } = agendaWeek(week);
  const remove = useRemoveInterview(account);
  const interviews = useQuery(careerInterviewsQuery(account, from, to));
  const schedule = agendaDays(days, agendaItems(journey.checklist, interviews.data ?? []));

  const visible = schedule.filter(({ key, items }) =>
    selected ? key === selected : items.length > 0,
  );

  function showWeek(date: Date) {
    setWeek(date);
    setSelected(null);
  }

  return (
    <Card size="sm">
      <CardHeader className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold">Agenda</h2>
          <CardDescription aria-live="polite">
            {weekLabel.formatRange(days[0], days[6]).replace(/\s/g, " ")}
          </CardDescription>
        </div>
        <div className="flex items-center gap-1">
          <Button variant="outline" onClick={() => showWeek(parseDay(today))}>
            Hoje
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Semana anterior"
            onClick={() => showWeek(addWeeks(week, -1))}
          >
            <HugeiconsIcon icon={ArrowLeft01Icon} aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Próxima semana"
            onClick={() => showWeek(addWeeks(week, 1))}
          >
            <HugeiconsIcon icon={ArrowRight01Icon} aria-hidden="true" />
          </Button>
        </div>
      </CardHeader>
      <CardContent className="grid gap-4">
        <ToggleGroup
          aria-label="Filtrar agenda por dia"
          value={selected ? [selected] : []}
          onValueChange={([key]) => setSelected(key ?? null)}
          className="grid w-full grid-cols-7 gap-1"
        >
          {schedule.map(({ key, date, items }) => (
            <ToggleGroupItem
              key={key}
              value={key}
              aria-current={key === today ? "date" : undefined}
              aria-label={`${dayLabel.format(date)}: ${items.length} ${items.length === 1 ? "compromisso" : "compromissos"}`}
              className="h-16 min-w-0 flex-col gap-0.5 rounded-xl px-0 tabular-nums transition-none aria-[current=date]:not-aria-pressed:bg-primary/10 aria-[current=date]:not-aria-pressed:text-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground motion-safe:active:not-focus-visible:scale-97"
            >
              <span className="text-xs capitalize">{weekday.format(date).replace(".", "")}</span>
              <span className="text-lg leading-6 font-semibold">{date.getDate()}</span>
              <span className="flex h-1 gap-0.5" aria-hidden="true">
                {items.slice(0, 3).map((item) => (
                  <span
                    key={item.id}
                    className="size-1 rounded-full bg-primary group-aria-pressed/toggle:bg-primary-foreground"
                  />
                ))}
              </span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <div className="grid gap-3 border-t pt-3">
          {visible.map(({ key, date, items }) => (
            <section key={key}>
              <div className="flex items-center justify-between">
                <h3 className="font-semibold first-letter:uppercase">
                  {key === today && "Hoje, "}
                  {dayLabel.format(date)}
                </h3>
                {selected && (
                  <Button variant="link" size="sm" onClick={() => setSelected(null)}>
                    Ver semana
                  </Button>
                )}
              </div>
              {items.length === 0 && interviews.isSuccess && (
                <p className="py-3 text-muted-foreground">Nada marcado para este dia.</p>
              )}
              <ul className="divide-y">
                {items.map((item) => {
                  const { interviewId } = item;

                  return (
                    <li key={item.id}>
                      <Item size="sm" className="gap-2 px-0 sm:gap-3">
                        <ItemMedia variant="icon" className="text-muted-foreground">
                          <HugeiconsIcon
                            icon={item.kind === "interview" ? Calendar01Icon : CheckListIcon}
                            aria-hidden="true"
                          />
                        </ItemMedia>
                        <ItemContent className="min-w-0 sm:grid sm:grid-cols-[3rem_1fr] sm:items-baseline">
                          {item.time ? (
                            <time className="text-xs font-semibold text-muted-foreground tabular-nums sm:text-sm">
                              {item.time}
                            </time>
                          ) : null}
                          <ItemTitle className="block wrap-anywhere sm:col-start-2">
                            {item.title}
                          </ItemTitle>
                          {item.detail ? (
                            <ItemDescription className="line-clamp-none wrap-anywhere sm:col-start-2">
                              {item.detail}
                            </ItemDescription>
                          ) : null}
                        </ItemContent>
                        {item.done ? <Badge variant="status-success">Concluída</Badge> : null}
                        {interviewId ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={remove.isPending}
                            onClick={() => remove.mutate(interviewId)}
                          >
                            Remover
                          </Button>
                        ) : null}
                      </Item>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          {visible.length === 0 && interviews.isSuccess && (
            <p className="py-3 text-center text-muted-foreground">Nada marcado para esta semana.</p>
          )}
          {interviews.isPending && (
            <p role="status" className="text-muted-foreground">
              Carregando entrevistas…
            </p>
          )}
          <EmployeeError message={interviews.error?.message} />
          <EmployeeError message={remove.error?.message} />
        </div>
      </CardContent>
    </Card>
  );
}
