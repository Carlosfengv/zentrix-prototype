import { z } from "zod";

export const capabilityDistributionSchema = z.object({
  enabledForDistribution: z.boolean(),
  reachesNobody: z.boolean(),
  targets: z.array(z.object({
    targetType: z.enum(["tenant", "department", "functionalGroup", "workspace", "user"]),
    targetId: z.string(),
    displayName: z.string(),
    status: z.string(),
  })),
});

export type CapabilityDistribution = z.infer<typeof capabilityDistributionSchema>;
