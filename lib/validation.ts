/**
 * Zod schemas shared by the /api/admin/* routes and the admin forms.
 * Kept in one place so the API and the UI validate the same rules.
 */
import { z } from "zod";

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, "Must be a valid id.");
const optionalObjectId = z.string().regex(/^[0-9a-fA-F]{24}$/, "Must be a valid id.").nullable().optional();
const url = z.string().trim().url("Must be a valid URL.").max(1000);

/** Five-field cron: minute hour day-of-month month day-of-week. */
export const cronSchema = z
  .string()
  .trim()
  .regex(
    /^(\*|\d+|\*\/\d+|\d+-\d+|\d+(,\d+)+)(\s+(\*|\d+|\*\/\d+|\d+-\d+|\d+(,\d+)+)){4}$/,
    "Must be a 5-field cron expression (minute hour day month weekday).",
  );

/**
 * True when a PATCH body actually contains `key`.
 * Zod `.default()` fills in ABSENT keys ("" / [] / false) on
 * `articleUpdateSchema`, so a partial update must test presence — not
 * `parsed.x !== undefined` — before overwriting a field. Without this,
 * any edit silently wipes the image credit, tags, references, keywords
 * and the featured/breaking flags (seen live 2026-12-03).
 */
export function bodyHasKey(body: unknown, key: string): boolean {
  return (
    body !== null &&
    typeof body === "object" &&
    Object.prototype.hasOwnProperty.call(body, key)
  );
}

export const automationSettingsSchema = z.object({
    dailyTarget: z.number().int().min(1, "Daily target must be at least 1.").max(50),
    researchCron: cronSchema,
    publishCron: cronSchema,
    preferredCategories: z.array(objectId).max(12),
    geography: z.string().trim().min(1).max(120),
    language: z.string().trim().min(2).max(10),
    aiModel: z.string().trim().min(1).max(120),
    minQualityScore: z.number().int().min(0).max(100),
    minTopicScore: z.number().int().min(0).max(100).optional().default(40),
    autoPublish: z.boolean(),
    manualApproval: z.boolean(),
    isPaused: z.boolean(),
  });

export type AutomationSettingsInput = z.infer<typeof automationSettingsSchema>;

export const topicCreateSchema = z.object({
  title: z.string().trim().min(3).max(200),
  keywords: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  source: z.string().trim().min(1).max(120),
  sourceUrl: url,
  score: z.number().int().min(0).max(100),
  categoryId: optionalObjectId,
  scoreBreakdown: z
    .object({
      interest: z.number().int().min(0).max(100),
      momentum: z.number().int().min(0).max(100),
      freshness: z.number().int().min(0).max(100),
      intent: z.number().int().min(0).max(100),
      competition: z.number().int().min(0).max(100),
      sources: z.number().int().min(0).max(100),
    })
    .partial()
    .optional(),
  notes: z.string().trim().max(1000).optional().default(""),
});

export const topicStatusSchema = z.object({
  status: z.enum(["approved", "rejected", "used", "expired", "discovered"]),
  notes: z.string().trim().max(1000).optional(),
});

export const articleReferenceInputSchema = z.object({
  url,
  title: z.string().trim().min(1).max(300),
  publisher: z.string().trim().min(1).max(120),
});

export const articleCreateSchema = z.object({
  title: z.string().trim().min(3).max(200),
  excerpt: z.string().trim().min(1).max(400),
  content: z.string().trim().min(1, "Content is required."),
  categoryId: objectId,
  authorName: z.string().trim().min(1).max(120),
  authorBio: z.string().trim().min(1).max(600),
  authorId: optionalObjectId,
  seoTitle: z.string().trim().min(1).max(70),
  seoDescription: z.string().trim().min(1).max(170),
  seoKeywords: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  seoOgImage: z.string().trim().max(1000).optional().nullable(),
  seoCanonical: z.string().trim().max(1000).optional().nullable(),
  featuredImageUrl: z.string().trim().max(1000).optional().nullable(),
  featuredImageAlt: z.string().trim().max(200).default(""),
  featuredImageCredit: z.string().trim().max(200).default(""),
  tags: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  sources: z.array(z.object({ title: z.string().trim().min(1).max(200), url })).max(20).default([]),
  references: z.array(articleReferenceInputSchema).max(20).default([]),
  topicId: optionalObjectId,
  isFeatured: z.boolean().optional().default(false),
  isBreaking: z.boolean().optional().default(false),
});

export const articleUpdateSchema = articleCreateSchema.partial().extend({
  status: z.enum(["draft", "scheduled", "published"]).optional(),
  scheduledFor: z.string().datetime({ offset: true }).optional().nullable(),
  qualityScore: z.number().int().min(0).max(100).optional().nullable(),
});

export const articleScheduleSchema = z.object({
  scheduledFor: z.string().datetime({ offset: true }),
});

export type ArticleCreateInput = z.infer<typeof articleCreateSchema>;
