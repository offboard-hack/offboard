import { fireTaskStatusChanged, type FireRules } from "../../shared/rule-dispatch.js";
import { trackPackage, type TrackingConfig } from "./correios.js";
import type { OffboardingsRepository } from "./repository.js";

export function trackedShipmentsCheck(
  repos: Pick<
    OffboardingsRepository,
    "getTrackedTasks" | "updateTaskStatus" | "markEquipmentReturned"
  >,
  trackingEnabled: (orgId: string) => Promise<boolean>,
  fireRules: FireRules,
  tracking?: TrackingConfig,
) {
  return async (orgId?: string) => {
    const tracked = await repos.getTrackedTasks(orgId);
    const delivered: string[] = [];

    const results = await Promise.allSettled(
      tracked.map(async (task) => {
        if (!tracking || !(await trackingEnabled(task.orgId))) return;

        // WARNING: getTrackedTasks guarantees non-null trackingCode
        const result = await trackPackage(task.trackingCode as string, tracking);

        if (!result.delivered) return;

        const updated = await repos.updateTaskStatus(task.orgId, task.id, "done");

        if (!updated) return;

        delivered.push(task.id);

        if (task.stepId === "collect") {
          await repos.markEquipmentReturned(task.orgId, task.caseId);
        }

        await fireTaskStatusChanged(fireRules, {
          orgId: task.orgId,
          taskId: task.id,
          taskTitle: task.title,
          status: "done",
          phase: task.phase,
          stepId: task.stepId,
        });

        await fireRules("correios.delivered", {
          orgId: task.orgId,
          task: {
            id: task.id,
            title: task.title,
            status: "done",
            phase: task.phase ?? undefined,
            stepId: task.stepId ?? undefined,
          },
          case: { id: task.caseId, name: task.caseName },
        });
      }),
    );

    return { checked: results.length, delivered };
  };
}

export type CheckTrackedShipments = ReturnType<typeof trackedShipmentsCheck>;
