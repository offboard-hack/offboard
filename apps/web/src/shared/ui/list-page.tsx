import { Link } from "@tanstack/react-router";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "./shadcn/breadcrumb";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../lib/utils";
import { Card, CardHeader } from "./shadcn/card";

const tones = {
  primary: { icon: "bg-primary/10 text-primary", gradient: "from-primary/18 via-primary/4" },
  sky: {
    icon: "bg-sky-500/15 text-sky-800 dark:text-sky-200",
    gradient: "from-sky-400/22 via-sky-400/5",
  },
  teal: {
    icon: "bg-teal-500/15 text-teal-800 dark:text-teal-200",
    gradient: "from-teal-400/20 via-teal-400/5",
  },
  danger: {
    icon: "bg-destructive/10 text-destructive",
    gradient: "from-destructive/16 via-destructive/4",
  },
  warning: {
    icon: "bg-amber-500/15 text-amber-800 dark:text-amber-200",
    gradient: "from-amber-400/22 via-amber-400/5",
  },
  success: {
    icon: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200",
    gradient: "from-emerald-400/20 via-emerald-400/5",
  },
};

export type ListMetric = {
  label: string;
  value: number | string;
  icon: ComponentProps<typeof HugeiconsIcon>["icon"];
  tone: keyof typeof tones;
};

export function ListMetrics({ title, metrics }: { title: string; metrics: ListMetric[] }) {
  if (metrics.length === 0) {
    return null;
  }

  return (
    <div
      role="group"
      aria-label={`Resumo: ${title}`}
      className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-5"
    >
      {metrics.map(({ label, value, icon, tone }) => (
        <Card
          key={label}
          size="sm"
          className={cn("bg-radial-[ellipse_at_92%_7%] to-transparent", tones[tone].gradient)}
        >
          <CardHeader>
            <div className="relative flex min-w-0 items-center justify-between gap-2">
              <dl className="min-w-0">
                <dt className="text-sm text-muted-foreground @max-[12rem]/card-header:min-h-10 @max-[12rem]/card-header:pr-8">
                  {label}
                </dt>
                <dd className="mt-1 text-2xl font-semibold tabular-nums @max-[12rem]/card-header:text-xl">
                  {value}
                </dd>
              </dl>
              <span
                className={cn(
                  "grid size-9 shrink-0 place-items-center rounded-lg @max-[12rem]/card-header:absolute @max-[12rem]/card-header:top-0 @max-[12rem]/card-header:right-0 @max-[12rem]/card-header:size-7",
                  tones[tone].icon,
                )}
              >
                <HugeiconsIcon icon={icon} aria-hidden="true" className="size-4" />
              </span>
            </div>
          </CardHeader>
        </Card>
      ))}
    </div>
  );
}

export function ListPage({
  title,
  pending = false,
  breadcrumb,
  metrics,
  children,
}: {
  title: string;
  pending?: boolean;
  breadcrumb?: ReactNode;
  metrics?: ListMetric[];
  children: ReactNode;
}) {
  return (
    <div className="mx-auto grid w-full min-w-0 max-w-[100rem] gap-5 px-3 py-4 sm:px-6 sm:py-6">
      <h1
        id={pending ? undefined : "titulo-pagina"}
        tabIndex={pending ? undefined : -1}
        className="sr-only"
      >
        {title}
      </h1>
      {breadcrumb}
      {metrics && <ListMetrics title={title} metrics={metrics} />}
      {children}
    </div>
  );
}

export function ListBreadcrumb({ title }: { title: string }) {
  return (
    <Breadcrumb aria-label="Localização">
      <BreadcrumbList>
        <BreadcrumbItem>
          <BreadcrumbLink render={<Link to="/painel" />}>Painel</BreadcrumbLink>
        </BreadcrumbItem>
        <BreadcrumbSeparator />
        <BreadcrumbItem>
          <BreadcrumbPage>{title}</BreadcrumbPage>
        </BreadcrumbItem>
      </BreadcrumbList>
    </Breadcrumb>
  );
}
