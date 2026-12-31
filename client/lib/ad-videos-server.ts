import { NextRequest, NextResponse } from "next/server";
import { v2 as cloudinary } from "cloudinary";
import { prisma } from "@/lib/prisma";
import { createAdminClient } from "@/lib/supabase/server";
import { getApiAuthContext, AuthContext } from "@/lib/auth-server";
import type { HomeAdVideoDTO } from "@/lib/types";

export type { HomeAdVideoDTO };

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timeoutId: NodeJS.Timeout;
  const timeoutPromise = new Promise<T>((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error(`Timeout: ${label} took longer than ${ms}ms`));
    }, ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    clearTimeout(timeoutId);
  });
}

function serializeVideo(row: Record<string, unknown>): HomeAdVideoDTO {
  return {
    id: String(row.id),
    title: String(row.title ?? ""),
    subtitle: typeof row.subtitle === "string" ? row.subtitle : null,
    videoUrl: String(row.videoUrl ?? ""),
    publicId: typeof row.publicId === "string" ? row.publicId : null,
    ctaText: typeof row.ctaText === "string" ? row.ctaText : null,
    ctaLink: typeof row.ctaLink === "string" ? row.ctaLink : null,
    orderIndex: typeof row.orderIndex === "number" ? row.orderIndex : Number(row.orderIndex) || 0,
    isActive: row.isActive !== undefined ? Boolean(row.isActive) : true,
    duration: typeof row.duration === "number" ? row.duration : row.duration != null ? Number(row.duration) : null,
    createdAt: row.createdAt ? new Date(String(row.createdAt)).toISOString() : new Date().toISOString(),
    updatedAt: row.updatedAt ? new Date(String(row.updatedAt)).toISOString() : new Date().toISOString(),
  };
}

export function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === "object" && err !== null && "message" in err && typeof (err as { message?: unknown }).message === "string") {
    return (err as { message: string }).message;
  }
  return fallback;
}

export function configureCloudinary() {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
  return cloudinary;
}

export function sanitizeSafeUrl(
  rawUrl: unknown,
  { allowRelative = true }: { allowRelative?: boolean } = {}
): string | null {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  if (allowRelative && trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    return null;
  }

  return null;
}

export async function requireAdminAuth(
  req: NextRequest
): Promise<{ auth: AuthContext | null; error: NextResponse | null }> {
  const { auth, error } = await getApiAuthContext(req, ["ADMIN"]);
  if (error || !auth) {
    return {
      auth: null,
      error: error || NextResponse.json({ error: "Unauthorized: Admin role required" }, { status: 403 }),
    };
  }
  return { auth, error: null };
}

export async function getHomeAdVideos(
  options: { activeOnly?: boolean } = {}
): Promise<HomeAdVideoDTO[]> {
  const { activeOnly = false } = options;

  try {
    const rows = await withTimeout(
      prisma.homeAdVideo.findMany({
        where: activeOnly ? { isActive: true } : undefined,
        orderBy: [{ orderIndex: "asc" }, { createdAt: "asc" }],
      }),
      2500,
      "Prisma HomeAdVideo findMany"
    );
    return rows.map((row) => serializeVideo(row as unknown as Record<string, unknown>));
  } catch (err: unknown) {
    console.warn(`[AdVideos] Prisma query failed/timed out (${getErrorMessage(err, "unknown")}). Trying Supabase REST fallback.`);
  }

  try {
    const adminClient = createAdminClient();
    let query = adminClient
      .from("home_ad_videos")
      .select("*")
      .order("orderIndex", { ascending: true })
      .order("createdAt", { ascending: true });

    if (activeOnly) {
      query = query.eq("isActive", true);
    }

    const { data, error } = await query;
    if (error) {
      console.warn("[AdVideos] Supabase REST query failed:", error.message);
      return [];
    }

    return (data || []).map((row) => serializeVideo(row as Record<string, unknown>));
  } catch (fallbackErr: unknown) {
    console.warn("[AdVideos] Supabase REST fallback exception:", getErrorMessage(fallbackErr, "unknown"));
    return [];
  }
}

export async function destroyCloudinaryVideo(publicId: string | null | undefined): Promise<void> {
  if (!publicId || !process.env.CLOUDINARY_CLOUD_NAME) return;
  try {
    const cld = configureCloudinary();
    await cld.uploader.destroy(publicId, { resource_type: "video", invalidate: true });
  } catch (err: unknown) {
    console.warn("[AdVideos] Cloudinary destroy warning:", getErrorMessage(err, "unknown"));
  }
}
