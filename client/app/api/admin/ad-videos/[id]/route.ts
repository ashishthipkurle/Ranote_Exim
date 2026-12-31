import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import {
  destroyCloudinaryVideo,
  getErrorMessage,
  requireAdminAuth,
  sanitizeSafeUrl,
} from "@/lib/ad-videos-server";

export const dynamic = "force-dynamic";

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const { error: authError } = await requireAdminAuth(req);
    if (authError) return authError;

    const { id } = params;
    const body = await req.json();

    const updateData: {
      title?: string;
      subtitle?: string | null;
      ctaText?: string | null;
      ctaLink?: string | null;
      isActive?: boolean;
      orderIndex?: number;
    } = {};

    if (typeof body.title === "string") {
      const trimmedTitle = body.title.trim();
      if (!trimmedTitle) {
        return NextResponse.json(
          { error: "Title cannot be empty." },
          { status: 400 }
        );
      }
      updateData.title = trimmedTitle.slice(0, 120);
    }

    if (body.subtitle !== undefined) {
      updateData.subtitle =
        typeof body.subtitle === "string" && body.subtitle.trim()
          ? body.subtitle.trim().slice(0, 280)
          : null;
    }

    if (body.ctaText !== undefined) {
      updateData.ctaText =
        typeof body.ctaText === "string" && body.ctaText.trim()
          ? body.ctaText.trim().slice(0, 48)
          : null;
    }

    if (body.ctaLink !== undefined) {
      if (body.ctaLink === null || body.ctaLink === "") {
        updateData.ctaLink = null;
      } else {
        const sanitizedLink = sanitizeSafeUrl(body.ctaLink, { allowRelative: true });
        if (!sanitizedLink) {
          return NextResponse.json(
            { error: "CTA link must be a valid URL or internal path (starting with /)." },
            { status: 400 }
          );
        }
        updateData.ctaLink = sanitizedLink;
      }
    }

    if (typeof body.isActive === "boolean") {
      updateData.isActive = body.isActive;
    }

    if (typeof body.orderIndex === "number" && Number.isFinite(body.orderIndex)) {
      updateData.orderIndex = body.orderIndex;
    }

    const updated = await prisma.homeAdVideo.update({
      where: { id },
      data: updateData,
    });

    try {
      revalidatePath("/");
    } catch (revalErr) {
      console.warn("[Admin AdVideos API] revalidatePath warning:", revalErr);
    }

    return NextResponse.json({ success: true, video: updated });
  } catch (error: unknown) {
    console.error("[Admin AdVideos API] PUT error:", error);
    return NextResponse.json(
      { error: getErrorMessage(error, "Failed to update ad video") },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const { error: authError } = await requireAdminAuth(req);
    if (authError) return authError;

    const { id } = params;
    const existing = await prisma.homeAdVideo.findUnique({
      where: { id },
      select: { id: true, publicId: true },
    });

    if (!existing) {
      return NextResponse.json({ error: "Ad video not found." }, { status: 404 });
    }

    await prisma.homeAdVideo.delete({ where: { id } });

    // Best-effort cleanup in Cloudinary so deleted ad videos don't leak storage
    await destroyCloudinaryVideo(existing.publicId);

    try {
      revalidatePath("/");
    } catch (revalErr) {
      console.warn("[Admin AdVideos API] revalidatePath warning:", revalErr);
    }

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    console.error("[Admin AdVideos API] DELETE error:", error);
    return NextResponse.json(
      { error: getErrorMessage(error, "Failed to delete ad video") },
      { status: 500 }
    );
  }
}
