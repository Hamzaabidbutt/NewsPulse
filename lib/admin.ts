/**
 * Admin helpers: role matrix, article status transitions, audit logging,
 * settings singleton access, and the shared API error responder.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError } from "./errors";
import { logger } from "./logger";
import { requireRole, type SessionUser } from "./auth";
import { connectDB } from "./db";
import { AutomationSettingsModel, DEFAULT_AUTOMATION_SETTINGS } from "@/models/AutomationSettings";
import { PublishingHistoryModel, type PublishingAction } from "@/models/PublishingHistory";
import type { ArticleStatus } from "@/models/Article";
import type { UserRole } from "@/models/User";

/** Role matrix — admin can do everything; editor manages content only. */
export type AdminCapability =
  | "articles.manage"
  | "topics.manage"
  | "settings.manage"
  | "users.manage"
  | "analytics.view";

const ROLE_CAPABILITIES: Record<UserRole, AdminCapability[]> = {
  admin: ["articles.manage", "topics.manage", "settings.manage", "users.manage", "analytics.view"],
  editor: ["articles.manage", "topics.manage", "analytics.view"],
};

export function canPerform(role: UserRole, capability: AdminCapability): boolean {
  return ROLE_CAPABILITIES[role].includes(capability);
}

export function requireCapability(capability: AdminCapability): (user: SessionUser) => boolean {
  return (user) => canPerform(user.role, capability);
}

/** Throws 403 unless the session user holds the capability. */
export async function requireAdminCapability(capability: AdminCapability): Promise<SessionUser> {
  const user = await requireRole("admin", "editor");
  if (!canPerform(user.role, capability)) {
    throw new ApiError(
      403,
      `Your role (${user.role}) cannot do this. Only admins can manage ${capability.split(".")[0]}.`,
      "forbidden",
    );
  }
  return user;
}

/** Article status machine. `scheduled` requires a scheduledFor date (enforced in the route). */
const ALLOWED_TRANSITIONS: Record<ArticleStatus, ArticleStatus[]> = {
  draft: ["scheduled", "published"],
  scheduled: ["draft", "published"],
  published: ["draft"],
};

export function canTransition(from: ArticleStatus, to: ArticleStatus): boolean {
  if (from === to) return true;
  return ALLOWED_TRANSITIONS[from].includes(to);
}

/** Shared JSON error responder for /api/admin/* routes. */
export function handleApiError(err: unknown): NextResponse {
  if (err instanceof z.ZodError) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "validation_error",
          message: "Please check the submitted fields.",
          details: err.flatten().fieldErrors,
        },
      },
      { status: 400 },
    );
  }
  if (err instanceof ApiError) {
    return NextResponse.json(
      { ok: false, error: { code: err.code ?? "error", message: err.message } },
      { status: err.status },
    );
  }
  const errObj = err as { code?: number; keyPattern?: unknown; message?: string };
  if (errObj?.code === 11000) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "duplicate",
          message: "A record with the same unique value already exists.",
        },
      },
      { status: 409 },
    );
  }
  logger.error("admin api error", { error: err instanceof Error ? err.message : String(err) });
  return NextResponse.json(
    { ok: false, error: { code: "internal_error", message: "Something went wrong. Please try again." } },
    { status: 500 },
  );
}

/** Fetch the singleton settings, creating it with safe defaults if missing. */
export async function getAutomationSettings() {
  await connectDB();
  const settings = await AutomationSettingsModel.findOneAndUpdate(
    { key: "singleton" },
    { $setOnInsert: { ...DEFAULT_AUTOMATION_SETTINGS, preferredCategories: [] } },
    { upsert: true, returnDocument: "after" },
  ).lean();
  return settings;
}

/** Append one audit row. Never throws — audit failure must not break the action. */
export async function logPublishingHistory(
  articleId: string,
  action: PublishingAction,
  actor: SessionUser | "system",
  note = "",
): Promise<void> {
  try {
    await PublishingHistoryModel.create({
      article: articleId,
      action,
      actor: actor === "system" ? "system" : actor.id,
      actorName: actor === "system" ? "System" : actor.name || actor.email,
      note,
    });
  } catch (err) {
    logger.error("publishing history write failed", {
      error: err instanceof Error ? err.message : String(err),
      articleId,
      action,
    });
  }
}

/** Lean-doc serializer: ObjectIds/dates become plain JSON-safe values. */
export function toPlain<T>(doc: T): T {
  return JSON.parse(
    JSON.stringify(doc, (_key, value) => {
      if (value && typeof value === "object" && "$oid" in value) return value.$oid;
      return value;
    }),
  ) as T;
}
