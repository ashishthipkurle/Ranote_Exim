import { NextResponse } from "next/server";
import { getHomeAdVideos } from "@/lib/ad-videos-server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const videos = await getHomeAdVideos({ activeOnly: true });
    return NextResponse.json({
      success: true,
      videos,
    });
  } catch (error) {
    console.error("[Public AdVideos API] GET error:", error);
    return NextResponse.json(
      { error: "Failed to load ad videos", videos: [] },
      { status: 500 }
    );
  }
}
