import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const IS_VERCEL = process.env.VERCEL === "1";

export type IdleMediaMode = "video" | "image" | "off";

const IDLE_IMAGE = "/images/thubidle.jpeg";

function parseMode(value: unknown, enabled: unknown): IdleMediaMode | null {
  if (value === "video" || value === "image" || value === "off") return value;
  if (typeof enabled === "boolean") return enabled ? "video" : "off";
  return null;
}

/** GET — what this machine shows when the home screen is idle. */
export async function GET() {
  if (IS_VERCEL) {
    return NextResponse.json({
      success: true,
      mode: "video" satisfies IdleMediaMode,
      enabled: true,
      image: IDLE_IMAGE,
      source: "env",
    });
  }

  try {
    const { sqliteDb } = await import("@/lib/sqlite-db");
    const mode = sqliteDb.getIdleMediaMode();
    return NextResponse.json({
      success: true,
      mode,
      enabled: mode === "video",
      image: IDLE_IMAGE,
      source: "database",
    });
  } catch (error: unknown) {
    console.error("[Idle Videos API] GET error:", error);
    return NextResponse.json({
      success: true,
      mode: "video" satisfies IdleMediaMode,
      enabled: true,
      image: IDLE_IMAGE,
      source: "fallback",
    });
  }
}

/** POST — choose video, the hiring image, or off. Stored on this kiosk only. */
export async function POST(request: NextRequest) {
  if (IS_VERCEL) {
    return NextResponse.json(
      {
        success: false,
        error: "Idle screen choice is only available on the kiosk machine.",
      },
      { status: 503 }
    );
  }

  try {
    const body = await request.json();
    const mode = parseMode(body?.mode, body?.enabled);
    if (!mode) {
      return NextResponse.json(
        { success: false, error: "Choose video, image, or off." },
        { status: 400 }
      );
    }

    const { sqliteDb } = await import("@/lib/sqlite-db");
    sqliteDb.setIdleMediaMode(mode);

    const message =
      mode === "image"
        ? "This machine will show the hiring image on the home screen"
        : mode === "video"
          ? "This machine will play the idle videos"
          : "The idle screen is off on this machine";

    return NextResponse.json({
      success: true,
      mode,
      enabled: mode === "video",
      image: IDLE_IMAGE,
      message,
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Failed to update idle screen";
    console.error("[Idle Videos API] POST error:", error);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
