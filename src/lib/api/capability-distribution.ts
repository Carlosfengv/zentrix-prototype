import { z } from "zod";

export const distributionTargetSelectionSchema = z.object({
  targetType: z.enum(["tenant", "workspace", "user"]),
  targetId: z.string().min(1).max(160),
  effectiveFrom: z.iso.datetime().optional(),
  effectiveUntil: z.iso.datetime().optional(),
}).refine(
  ({ effectiveFrom, effectiveUntil }) => !effectiveFrom || !effectiveUntil || Date.parse(effectiveFrom) < Date.parse(effectiveUntil),
  { message: "结束时间必须晚于开始时间。" },
);

export const distributionTargetsSchema = z.array(distributionTargetSelectionSchema).max(100);

export const capabilityDistributionSchema = z.object({
  enabledForDistribution: z.boolean(),
  reachesNobody: z.boolean(),
  targets: z.array(z.object({
    targetType: z.enum(["tenant", "department", "functionalGroup", "workspace", "user"]),
    targetId: z.string(),
    displayName: z.string(),
    status: z.string(),
    effectiveFrom: z.string().nullish(),
    effectiveUntil: z.string().nullish(),
  })),
});

export type CapabilityDistribution = z.infer<typeof capabilityDistributionSchema>;
export type DistributionTarget = CapabilityDistribution["targets"][number];
export type DistributionTargetSelection = z.infer<typeof distributionTargetSelectionSchema>;

export function distributionTargetStatus(target: DistributionTarget, now = Date.now()) {
  if (target.status !== "effective") return "disabled";
  if (target.effectiveFrom && Date.parse(target.effectiveFrom) > now) return "scheduled";
  if (target.effectiveUntil && Date.parse(target.effectiveUntil) <= now) return "expired";
  return "effective";
}
