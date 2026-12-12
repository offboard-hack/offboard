import type { Database } from "@offboard/db/client";
import { and, asc, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { employeeAccess, equipment, offboardingCases, subtasks, tasks } from "@offboard/db/schema";
import { emptyEmployeePlan, personKey } from "@offboard/employee";

import { attachWaitingEquipment, normalizeHolderEmail } from "../../shared/equipment-holder.js";
import { checklistPhases, type ChecklistLayout } from "../../shared/checklist.js";
import { saoPauloDate } from "../../shared/sao-paulo-date.js";

function checklistTasks(
  orgId: string,
  caseId: string,
  person: Omit<NewOffboarding, "email" | "personalEmail">,
  layout: ChecklistLayout,
) {
  const ordered = checklistPhases.flatMap((phase) => layout.filter((step) => step.phase === phase));

  return ordered
    .filter(
      (step) =>
        step.rules?.every(({ field, operator, value }) => {
          const matches =
            person[field].trim().localeCompare(value, "pt-BR", { sensitivity: "base" }) === 0;

          return operator === "equals" ? matches : !matches;
        }) ?? true,
    )
    .map(({ id, title, team, phase, deadlineOffset, deadlineTime }, position) => {
      let dueDate: string | null = null;

      if (deadlineOffset != null) {
        const date = new Date(person.deadline + "T00:00:00Z");
        date.setUTCDate(date.getUTCDate() + deadlineOffset);
        dueDate = date.toISOString().slice(0, 10);
      }

      const dueTime = dueDate && deadlineTime ? deadlineTime : null;

      return {
        orgId,
        caseId,
        title,
        team,
        phase,
        position,
        dueDate,
        dueTime,
        checklistStepId: id,
      };
    });
}

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

async function insertTasks(tx: Transaction, caseTasks: ReturnType<typeof checklistTasks>) {
  for (let index = 0; index < caseTasks.length; index += 1_000) {
    await tx.insert(tasks).values(caseTasks.slice(index, index + 1_000));
  }
}

type TaskStatus = (typeof tasks.$inferSelect)["status"];

type NewOffboarding = Pick<
  typeof offboardingCases.$inferInsert,
  "name" | "role" | "department" | "deadline"
> & { email: string; personalEmail?: string };

type BulkOffboardingRow = Pick<NewOffboarding, "name" | "department">;

function defaultDeadline() {
  const date = new Date(`${saoPauloDate(new Date())}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 14);

  return date.toISOString().slice(0, 10);
}

export function createOffboardingsRepository(db: Database) {
  async function listOffboardings(orgId: string) {
    const rows = await db
      .select({
        id: offboardingCases.id,
        name: offboardingCases.name,
        role: offboardingCases.role,
        department: offboardingCases.department,
        deadline: offboardingCases.deadline,
        completed: sql<number>`count(${tasks.id}) filter (where ${tasks.status} = 'done')::int`,
        total: sql<number>`count(${tasks.id})::int`,
      })
      .from(offboardingCases)
      .leftJoin(tasks, eq(tasks.caseId, offboardingCases.id))
      .where(eq(offboardingCases.orgId, orgId))
      .groupBy(offboardingCases.id)
      .orderBy(asc(offboardingCases.deadline), asc(offboardingCases.name));

    return rows;
  }

  function fetchOffboarding(orgId: string, id: string) {
    return db.query.offboardingCases.findFirst({
      where: and(eq(offboardingCases.id, id), eq(offboardingCases.orgId, orgId)),
      with: {
        tasks: {
          orderBy: asc(tasks.position),
          with: { subtasks: { orderBy: asc(subtasks.position) } },
        },
      },
    });
  }

  async function getOffboarding(orgId: string, id: string) {
    const found = await fetchOffboarding(orgId, id);

    if (!found) return null;

    return serializeOffboarding(found);
  }

  function serializeOffboarding(found: NonNullable<Awaited<ReturnType<typeof fetchOffboarding>>>) {
    const caseTasks = found.tasks.map((task) => ({
      id: task.id,
      title: task.title,
      team: task.team,
      status: task.status,
      description: task.description,
      dueDate: task.dueDate,
      trackingCode: task.trackingCode,
      subtasks: task.subtasks.map((sub) => ({
        id: sub.id,
        title: sub.title,
        done: sub.done,
      })),
    }));

    return {
      id: found.id,
      name: found.name,
      role: found.role,
      department: found.department,
      deadline: found.deadline,
      completed: caseTasks.filter((task) => task.status === "done").length,
      total: caseTasks.length,
      tasks: caseTasks,
    };
  }

  async function listOffboardingsWithTasksJson(orgId: string) {
    const result = await db.execute<{ payload: string }>(sql`
      WITH subs AS (
        SELECT
          task_id,
          json_agg(row_to_json(s_row) ORDER BY pos ASC) AS subtasks
        FROM (
          SELECT task_id, position AS pos, (SELECT x FROM (SELECT id, title, done) x) AS s_row
          FROM subtasks
          WHERE org_id = ${orgId}
        ) q
        GROUP BY task_id
      ),
      ts AS (
        SELECT
          case_id,
          count(*) FILTER (WHERE status = 'done')::int AS completed,
          count(*)::int AS total,
          json_agg(row_to_json(t_row) ORDER BY pos ASC) AS tasks
        FROM (
          SELECT
            t.case_id,
            t.status,
            t.position AS pos,
            (SELECT x FROM (
              SELECT
                t.id,
                t.title,
                t.team,
                t.status,
                t.description,
                t.due_date AS "dueDate",
                t.tracking_code AS "trackingCode",
                COALESCE(s.subtasks, '[]'::json) AS subtasks
            ) x) AS t_row
          FROM tasks t
          LEFT JOIN subs s ON s.task_id = t.id
          WHERE t.org_id = ${orgId}
        ) q
        GROUP BY case_id
      )
      SELECT COALESCE(
        json_agg(row_to_json(c_row) ORDER BY deadline ASC, name ASC),
        '[]'::json
      )::text AS payload
      FROM (
        SELECT
          c.deadline,
          c.name,
          (SELECT x FROM (
            SELECT
              c.id,
              c.name,
              c.role,
              c.department,
              c.deadline,
              COALESCE(ts.completed, 0)::int AS completed,
              COALESCE(ts.total, 0)::int AS total,
              COALESCE(ts.tasks, '[]'::json) AS tasks
          ) x) AS c_row
        FROM offboarding_cases c
        LEFT JOIN ts ON ts.case_id = c.id
        WHERE c.org_id = ${orgId}
      ) q
    `);

    return result.rows[0].payload;
  }

  async function listOffboardingsWithTasks(orgId: string) {
    const payload = await listOffboardingsWithTasksJson(orgId);

    // WARNING: listOffboardingsWithTasksJson builds the exact serializeOffboarding shape in SQL.
    return JSON.parse(payload) as ReturnType<typeof serializeOffboarding>[];
  }

  async function listOffboardingsSummaryJson(orgId: string) {
    const result = await db.execute<{ payload: string }>(sql`
      WITH per_team AS (
        SELECT
          case_id,
          team,
          count(*) FILTER (WHERE status = 'done')::int AS done_cnt,
          count(*)::int AS total_cnt,
          count(*) FILTER (WHERE status <> 'done')::int AS pending_cnt,
          min(position) FILTER (WHERE status <> 'done') AS first_pending_pos
        FROM tasks
        WHERE org_id = ${orgId}
        GROUP BY case_id, team
      ),
      per_case AS (
        SELECT
          case_id,
          sum(done_cnt)::int AS completed,
          sum(total_cnt)::int AS total,
          json_object_agg(team, pending_cnt ORDER BY first_pending_pos ASC)
            FILTER (WHERE pending_cnt > 0) AS pending_by_team
        FROM per_team
        GROUP BY case_id
      ),
      tracked AS (
        SELECT
          case_id,
          json_agg(
            json_build_object(
              'id', id,
              'title', title,
              'dueDate', due_date,
              'trackingCode', tracking_code
            )
            ORDER BY position ASC
          ) AS tracked_tasks
        FROM tasks
        WHERE org_id = ${orgId} AND tracking_code IS NOT NULL
        GROUP BY case_id
      )
      SELECT COALESCE(
        json_agg(row_to_json(c_row) ORDER BY deadline ASC, name ASC),
        '[]'::json
      )::text AS payload
      FROM (
        SELECT
          c.deadline,
          c.name,
          (SELECT x FROM (
            SELECT
              c.id,
              c.name,
              c.role,
              c.department,
              c.deadline,
              COALESCE(pc.completed, 0)::int AS completed,
              COALESCE(pc.total, 0)::int AS total,
              COALESCE(pc.pending_by_team, '{}'::json) AS "pendingByTeam",
              COALESCE(tr.tracked_tasks, '[]'::json) AS "trackedTasks"
          ) x) AS c_row
        FROM offboarding_cases c
        LEFT JOIN per_case pc ON pc.case_id = c.id
        LEFT JOIN tracked tr ON tr.case_id = c.id
        WHERE c.org_id = ${orgId}
      ) q
    `);

    return result.rows[0].payload;
  }

  async function createOffboarding(
    orgId: string,
    data: NewOffboarding,
    layout: ChecklistLayout = [],
  ) {
    const { email, personalEmail, ...caseData } = data;
    const normalizedEmail = normalizeHolderEmail(email);
    const normalizedPersonal = personalEmail ? normalizeHolderEmail(personalEmail) : null;

    return db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(offboardingCases)
        .values({ ...caseData, orgId })
        .returning({ id: offboardingCases.id });

      await tx.insert(employeeAccess).values({
        caseId: inserted.id,
        orgId,
        email: normalizedEmail,
        personalEmail: normalizedPersonal,
        plan: emptyEmployeePlan,
      });

      await attachWaitingEquipment(tx, orgId, inserted.id, [normalizedEmail, normalizedPersonal]);

      const caseTasks = checklistTasks(orgId, inserted.id, caseData, layout);
      await insertTasks(tx, caseTasks);

      return { id: inserted.id, ...caseData, completed: 0, total: caseTasks.length };
    });
  }

  async function bulkCreateOffboardings(
    orgId: string,
    rows: BulkOffboardingRow[],
    layout: ChecklistLayout = [],
  ) {
    if (rows.length === 0) return [];
    const deadline = defaultDeadline();

    return db.transaction(async (tx) => {
      const open = await tx
        .select({ name: offboardingCases.name })
        .from(offboardingCases)
        .leftJoin(tasks, eq(tasks.caseId, offboardingCases.id))
        .where(eq(offboardingCases.orgId, orgId))
        .groupBy(offboardingCases.id)
        .having(sql`count(${tasks.id}) = 0 or bool_or(${tasks.status} <> 'done')`);

      const taken = new Set(open.map(({ name }) => personKey(name)));

      const values = rows.flatMap((row) => {
        const key = personKey(row.name);

        if (taken.has(key)) return [];

        taken.add(key);

        return [{ ...row, role: "Não informado", deadline }];
      });

      if (values.length === 0) return [];

      const inserted = await tx
        .insert(offboardingCases)
        .values(values.map((value) => ({ ...value, orgId })))
        .returning({ id: offboardingCases.id });

      const tasksByCase = inserted.map(({ id }, index) =>
        checklistTasks(orgId, id, values[index], layout),
      );

      await insertTasks(tx, tasksByCase.flat());

      return inserted.map(({ id }, index) => ({
        id,
        ...values[index],
        completed: 0,
        total: tasksByCase[index].length,
      }));
    });
  }

  async function applyChecklist(orgId: string, caseId: string, layout: ChecklistLayout) {
    return db.transaction(async (tx) => {
      const [record] = await tx
        .select()
        .from(offboardingCases)
        .where(and(eq(offboardingCases.orgId, orgId), eq(offboardingCases.id, caseId)))
        .for("update");

      if (!record) return null;

      const [existing] = await tx
        .select({ id: tasks.id })
        .from(tasks)
        .where(and(eq(tasks.orgId, orgId), eq(tasks.caseId, caseId)))
        .limit(1);

      if (existing) return "has-tasks";

      const caseTasks = checklistTasks(orgId, caseId, record, layout);
      await insertTasks(tx, caseTasks);

      return { total: caseTasks.length };
    });
  }

  async function updateTaskStatus(orgId: string, taskId: string, status: TaskStatus) {
    const [updated] = await db
      .update(tasks)
      .set({ status, updatedAt: new Date() })
      .where(and(eq(tasks.id, taskId), eq(tasks.orgId, orgId)))
      .returning({
        id: tasks.id,
        title: tasks.title,
        team: tasks.team,
        status: tasks.status,
        description: tasks.description,
        dueDate: tasks.dueDate,
        trackingCode: tasks.trackingCode,
        phase: tasks.phase,
        stepId: tasks.checklistStepId,
      });

    if (!updated) return null;

    const subs = await db
      .select({ id: subtasks.id, title: subtasks.title, done: subtasks.done })
      .from(subtasks)
      .where(eq(subtasks.taskId, taskId))
      .orderBy(asc(subtasks.position));

    return { ...updated, subtasks: subs };
  }

  async function toggleSubtask(orgId: string, subtaskId: string) {
    const [row] = await db
      .update(subtasks)
      .set({ done: sql`NOT ${subtasks.done}`, updatedAt: new Date() })
      .where(and(eq(subtasks.id, subtaskId), eq(subtasks.orgId, orgId)))
      .returning({
        id: subtasks.id,
        title: subtasks.title,
        done: subtasks.done,
      });

    return row ?? null;
  }

  async function getTrackedTasks(orgId?: string) {
    return db
      .select({
        id: tasks.id,
        orgId: tasks.orgId,
        title: tasks.title,
        phase: tasks.phase,
        stepId: tasks.checklistStepId,
        trackingCode: tasks.trackingCode,
        caseId: tasks.caseId,
        caseName: offboardingCases.name,
      })
      .from(tasks)
      .innerJoin(offboardingCases, eq(offboardingCases.id, tasks.caseId))
      .where(
        and(
          isNotNull(tasks.trackingCode),
          ne(tasks.status, "done"),
          orgId ? eq(tasks.orgId, orgId) : undefined,
        ),
      );
  }

  async function unreturnedEquipment(orgId: string, caseId: string) {
    return db
      .select({
        id: equipment.id,
        tag: equipment.tag,
        item: equipment.item,
        status: equipment.status,
      })
      .from(equipment)
      .where(
        and(
          eq(equipment.orgId, orgId),
          eq(equipment.caseId, caseId),
          inArray(equipment.status, ["with_person", "scheduled", "transit", "failed"]),
        ),
      )
      .orderBy(asc(equipment.tag));
  }

  async function markEquipmentReturned(orgId: string, equipmentId: string) {
    await db
      .update(equipment)
      .set({ status: "received", updatedAt: new Date() })
      .where(and(eq(equipment.orgId, orgId), eq(equipment.id, equipmentId)));
  }

  async function setTrackingCode(orgId: string, taskId: string, code: string) {
    const [row] = await db
      .update(tasks)
      .set({ trackingCode: code, updatedAt: new Date() })
      .where(and(eq(tasks.id, taskId), eq(tasks.orgId, orgId)))
      .returning({ id: tasks.id, trackingCode: tasks.trackingCode });

    return row ?? null;
  }

  async function getTaskTrackingCode(orgId: string, taskId: string) {
    const [row] = await db
      .select({ id: tasks.id, trackingCode: tasks.trackingCode, status: tasks.status })
      .from(tasks)
      .where(and(eq(tasks.id, taskId), eq(tasks.orgId, orgId)));

    return row ?? null;
  }

  async function getTaskOrgId(taskId: string) {
    const [row] = await db.select({ orgId: tasks.orgId }).from(tasks).where(eq(tasks.id, taskId));

    return row?.orgId ?? null;
  }

  return {
    listOffboardings,
    listOffboardingsWithTasks,
    listOffboardingsWithTasksJson,
    listOffboardingsSummaryJson,
    getOffboarding,
    createOffboarding,
    bulkCreateOffboardings,
    applyChecklist,
    updateTaskStatus,
    toggleSubtask,
    getTrackedTasks,
    unreturnedEquipment,
    markEquipmentReturned,
    setTrackingCode,
    getTaskTrackingCode,
    getTaskOrgId,
  };
}

export type OffboardingsRepository = ReturnType<typeof createOffboardingsRepository>;
