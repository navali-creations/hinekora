import { z } from "zod";

import { AuraWorkflowOperatorSchema } from "./aura-workflows";
import { gameIds } from "./game-leagues";

export const workflowTransferMaxBytes = 2 * 1024 * 1024;
const operator = AuraWorkflowOperatorSchema.default("or");
const pixels = z.number().int().min(1).max(100_000);
export const ProfileWorkflowDocumentSchema = z.strictObject({
  format: z.literal("hinekora-profile-workflows"),
  formatVersion: z.literal(1),
  fallbackProfileId: z.string().min(1).max(128).nullable().default(null),
  rules: z
    .array(
      z.strictObject({
        profileId: z.string().min(1).max(128),
        enabled: z.boolean().default(true),
        operator: AuraWorkflowOperatorSchema.default("and"),
        groups: z
          .array(
            z.discriminatedUnion("type", [
              z.strictObject({
                type: z.literal("game"),
                operator,
                values: z.array(z.enum(gameIds)).min(1).max(24),
              }),
              z.strictObject({
                type: z.literal("source"),
                operator,
                values: z.array(z.string().min(1).max(768)).min(1).max(24),
              }),
              z.strictObject({
                type: z.literal("resolution"),
                operator,
                values: z
                  .array(z.strictObject({ width: pixels, height: pixels }))
                  .min(1)
                  .max(24),
              }),
            ]),
          )
          .min(1)
          .max(24),
      }),
    )
    .max(256),
});

export type ProfileWorkflowDocument = z.infer<
  typeof ProfileWorkflowDocumentSchema
>;
