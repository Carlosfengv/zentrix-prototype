import type { OpenRouterModelReference } from "@/lib/api/connect-models";

type GroupModelReference = Pick<OpenRouterModelReference, "contextTokens" | "maxOutputTokens" | "inputModalities" | "outputModalities">;

// Supplemental group specifications from https://openrouter.ai/api/v1/models, captured 2026-12-10.
// The two DeepSeek IDs refer to the V4 0423 models. The Sonnet alias refers to anthropic/claude-sonnet-5.5.
export const groupModelReferences: ReadonlyMap<string, GroupModelReference> = new Map([
  ["deepseek-v4-pro", { contextTokens: 1_048_576, maxOutputTokens: 393_216, inputModalities: ["text"], outputModalities: ["text"] }],
  ["deepseek-v4-flash", { contextTokens: 1_048_576, maxOutputTokens: 393_216, inputModalities: ["text"], outputModalities: ["text"] }],
  ["glm-5-turbo", { contextTokens: 202_752, maxOutputTokens: 131_072, inputModalities: ["text"], outputModalities: ["text"] }],
  ["sonnet-5.5", { contextTokens: 1_000_000, maxOutputTokens: 128_000, inputModalities: ["text", "image", "file"], outputModalities: ["text"] }],
]);
