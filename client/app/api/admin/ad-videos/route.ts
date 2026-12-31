import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import {
  getErrorMessage,
  getHomeAdVideos,
  requireAdminAuth,
  sanitizeSafeUrl,
} from "@/lib/ad-videos-server";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { error: authError } = await requireAdminAuth(req);
    if (authError) return authError;

    const videos = await getHomeAdVideos({ activeOnly: false });
    return NextResponse.json({
      success: true,
      videos,
    });
  } catch (error) {
    console.error("[Admin AdVideos API] GET error:", error);
    return NextResponse.json(
      { error: "Failed to fetch ad videos" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const { error: authError } = await requireAdminAuth(req);
    if (authError) return authError;

    const body = await req.json();
    const title = typeof body?.title === "string" ? body.title.trim() : "";
    const subtitle =
      typeof body?.subtitle === "string" && body.subtitle.trim()
        ? body.subtitle.trim()
        : null;
    const videoUrl = sanitizeSafeUrl(body?.videoUrl, { allowRelative: true });
    const publicId =
      typeof body?.publicId === "string" && body.publicId.trim()
        ? body.publicId.trim()
        : null;
    const ctaText =
      typeof body?.ctaText === "string" && body.ctaText.trim()
        ? body.ctaText.trim()
        : null;
    const ctaLink = sanitizeSafeUrl(body?.ctaLink, { allowRelative: true });
    const duration =
      typeof body?.duration === "number" && Number.isFinite(body.duration)
        ? body.duration
        : null;
    const isActive = body?.isActive !== undefined ? Boolean(body.isActive) : true;

    if (!title) {
      return NextResponse.json(
        { error: "Ad title is required." },
        { status: 400 }
      );
    }

    if (!videoUrl) {
      return NextResponse.json(
        { error: "A valid HTTPS or site-relative video URL is required." },
        { status: 400 }
      );
    }

    if (body?.ctaLink && !ctaLink) {
      return NextResponse.json(
        { error: "CTA link must be a valid URL or internal path (starting with /)." },
        { status: 400 }
      );
    }

    const existingCount = await prisma.homeAdVideo.count();

    const created = await prisma.homeAdVideo.create({
      data: {
        title: title.slice(0, 120),
        subtitle: subtitle ? subtitle.slice(0, 280) : null,
        videoUrl,
        publicId,
        ctaText: ctaText ? ctaText.slice(0, 48) : null,
        ctaLink,
        duration,
        isActive,
        orderIndex: existingCount,
      },
    });

    try {
      revalidatePath("/");
    } catch (revalErr) {
      console.warn("[Admin AdVideos API] revalidatePath warning:", revalErr);
    }

    return NextResponse.json({ success: true, video: created }, { status: 201 });
  } catch (error: unknown) {
    console.error("[Admin AdVideos API] POST error:", error);
    return NextResponse.json(
      { error: getErrorMessage(error, "Failed to create ad video") },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { error: authError } = await requireAdminAuth(req);
    if (authError) return authError;

    const body = await req.json();
    const orderedIds = Array.isArray(body?.orderedIds)
      ? body.orderedIds.filter((id: unknown): id is string => typeof id === "string" && id.trim().length > 0)
      : [];

    if (orderedIds.length === 0) {
      return NextResponse.json(
        { error: "orderedIds array is required." },
        { status: 400 }
      );
    }

    await prisma.$transaction(
      orderedIds.map((id: string, index: number) =>
        prisma.homeAdVideo.update({
          where: { id },
          data: { orderIndex: index },
        })
      )
    );

    try {
      revalidatePath("/");
    } catch (revalErr) {
      console.warn("[Admin AdVideos API] revalidatePath warning:", revalErr);
    }

    const videos = await getHomeAdVideos({ activeOnly: false });
    return NextResponse.json({ success: true, videos });
  } catch (error: unknown) {
    console.error("[Admin AdVideos API] PATCH error:", error);
    return NextResponse.json(
      { error: getErrorMessage(error, "Failed to reorder ad videos") },
      { status: 500 }
    );
  }
}
