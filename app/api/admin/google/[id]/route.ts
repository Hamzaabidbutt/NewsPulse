/**
 * PUT /api/admin/google/[id] — update the Search Console property URL
 * for one Google account. Admin only (settings.manage).
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, requireAdminCapability } from "@/lib/admin";
import { updateAccountProperty } from "@/lib/google/accounts";

const BodySchema = z.object({ propertyUrl: z.string().min(1).max(500) });

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireAdminCapability("settings.manage");
    const { id } = await params;
    const body = BodySchema.parse(await req.json());
    const account = await updateAccountProperty(id, body.propertyUrl);
    return NextResponse.json({ ok: true, account });
  } catch (err) {
    return handleApiError(err);
  }
}
