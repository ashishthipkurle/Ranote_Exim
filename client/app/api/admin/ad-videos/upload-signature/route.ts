import { NextRequest, NextResponse } from "next/server";
import { configureCloudinary, getErrorMessage, requireAdminAuth } from "@/lib/ad-videos-server";
import { validateVideoMetadata } from "@/lib/upload-validation";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const { error: authError } = await requireAdminAuth(req);
    if (authError) return authError;

    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;

    if (!cloudName || !apiKey || !apiSecret) {
      return NextResponse.json(
        { error: "Cloudinary media credentials are not configured on the server." },
        { status: 500 }
      );
    }

    const body = await req.json();
    const { fileName, fileType, fileSize } = body || {};

    const validation = validateVideoMetadata({
      fileName: String(fileName || ""),
      fileType: String(fileType || ""),
      fileSize: Number(fileSize || 0),
    });

    if (!validation.isValid) {
      return NextResponse.json(
        { error: validation.error || "Invalid video file." },
        { status: 400 }
      );
    }

    const cld = configureCloudinary();
    const timestamp = Math.round(Date.now() / 1000);
    const folder = "ranote-exim/ads";

    const signature = cld.utils.api_sign_request(
      { timestamp, folder },
      apiSecret
    );

    return NextResponse.json({
      success: true,
      signature,
      timestamp,
      cloudName,
      apiKey,
      folder,
    });
  } catch (error: unknown) {
    console.error("[AdVideos Signature API] POST error:", error);
    return NextResponse.json(
      { error: getErrorMessage(error, "Failed to generate video upload signature") },
      { status: 500 }
    );
  }
}
