import { NextResponse } from "next/server";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import { NewsletterSubscriberModel } from "@/models/NewsletterSubscriber";
import { logger } from "@/lib/logger";
import { ApiError } from "@/lib/errors";

const SubscribeSchema = z.object({
  email: z.string().trim().toLowerCase().email("Please enter a valid email address."),
});

/**
 * POST /api/newsletter — subscribe an email to the daily digest.
 * Validates with zod, dedupes by email (unique index), and answers
 * honestly: a duplicate email is a success ("already subscribed"), never
 * an error, and no subscriber counts are ever exposed.
 */
export async function POST(req: Request) {
  try {
    const body: unknown = await req.json().catch(() => null);
    const parsed = SubscribeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: { code: "invalid_email", message: "Please enter a valid email address." } },
        { status: 400 },
      );
    }
    await connectDB();
    const existing = await NewsletterSubscriberModel.findOne({ email: parsed.data.email }).lean();
    if (existing) {
      return NextResponse.json(
        { ok: true, subscribed: true, message: "This email is already subscribed." },
        { status: 200 },
      );
    }
    await NewsletterSubscriberModel.create({ email: parsed.data.email });
    logger.info("newsletter subscribed", { email: parsed.data.email });
    return NextResponse.json(
      { ok: true, subscribed: true, message: "Thanks for subscribing! Check your inbox to confirm." },
      { status: 201 },
    );
  } catch (err) {
    if (err instanceof ApiError) {
      return NextResponse.json(
        { ok: false, error: { code: err.code ?? "error", message: err.message } },
        { status: err.status },
      );
    }
    logger.error("newsletter subscribe failed", {
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { ok: false, error: { code: "service_unavailable", message: "Could not subscribe right now. Please try again later." } },
      { status: 503 },
    );
  }
}
