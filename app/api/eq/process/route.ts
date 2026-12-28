import { type NextRequest, NextResponse } from "next/server"
import type { EQBand, EQSuggestion } from "@/app/(main)/eq/page"
import { getAuthState } from "@/lib/auth"
import { eqAudioMetadataSchema } from "@/lib/validation"

// Metadata-only JSON payload; reject oversized bodies before parsing
const MAX_METADATA_BODY_BYTES = 4 * 1024

export async function POST(request: NextRequest) {
  try {
    // Check before reading the body, so that rejected requests cost almost nothing
    const { status } = await getAuthState()
    if (status === "unavailable") {
      return NextResponse.json(
        { error: "The sign-in service is temporarily unavailable. Please try again shortly." },
        { status: 503 },
      )
    }
    if (status !== "authenticated") {
      return NextResponse.json({ error: "Unauthorised" }, { status: 401 })
    }

    const contentLength = Number(request.headers.get("content-length"))
    if (Number.isFinite(contentLength) && contentLength > MAX_METADATA_BODY_BYTES) {
      return NextResponse.json({ error: "Request body too large." }, { status: 413 })
    }

    let rawBody: string
    try {
      rawBody = await request.text()
    } catch {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 })
    }

    if (Buffer.byteLength(rawBody, "utf8") > MAX_METADATA_BODY_BYTES) {
      return NextResponse.json({ error: "Request body too large." }, { status: 413 })
    }

    let body: unknown
    try {
      body = JSON.parse(rawBody)
    } catch {
      return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 })
    }

    const parsed = eqAudioMetadataSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid audio file metadata." },
        { status: 400 },
      )
    }

    const { name, size: fileSize } = parsed.data

    // Enhanced genre detection based on declared file metadata
    const fileName = name.toLowerCase()

    let genre = "Pop/Vocal" // Default
    let confidence = 0.6
    let description = "General audio enhancement with vocal clarity"

    // More sophisticated pattern matching
    if (fileName.includes("rock") || fileName.includes("metal") || fileName.includes("guitar")) {
      genre = "Rock/Metal"
      confidence = 0.9
      description = "Enhanced midrange clarity and controlled low-end for rock music"
    } else if (fileName.includes("jazz") || fileName.includes("acoustic") || fileName.includes("piano")) {
      genre = "Jazz/Acoustic"
      confidence = 0.85
      description = "Natural warmth with enhanced presence for acoustic instruments"
    } else if (
      fileName.includes("electronic") ||
      fileName.includes("edm") ||
      fileName.includes("techno") ||
      fileName.includes("house")
    ) {
      genre = "Electronic/EDM"
      confidence = 0.88
      description = "Punchy bass and crisp highs for electronic music"
    } else if (fileName.includes("classical") || fileName.includes("orchestra") || fileName.includes("symphony")) {
      genre = "Classical"
      confidence = 0.82
      description = "Balanced response preserving natural orchestral dynamics"
    } else if (fileName.includes("hip") || fileName.includes("rap") || fileName.includes("trap")) {
      genre = "Hip-Hop/Rap"
      confidence = 0.8
      description = "Enhanced bass presence with clear vocal articulation"
    }

    // Adjust confidence based on file characteristics
    if (fileSize > 10 * 1024 * 1024) {
      // Larger files might be higher quality
      confidence = Math.min(0.95, confidence + 0.1)
    }

    // Generate EQ suggestions with more variety
    const suggestions: Record<string, EQBand[]> = {
      "Rock/Metal": [
        { frequency: 32, gain: 2, q: 0.7, type: "lowshelf" },
        { frequency: 64, gain: 1, q: 1, type: "peaking" },
        { frequency: 125, gain: -1, q: 1.2, type: "peaking" },
        { frequency: 250, gain: 0, q: 1, type: "peaking" },
        { frequency: 500, gain: 1, q: 0.8, type: "peaking" },
        { frequency: 1000, gain: 2, q: 1, type: "peaking" },
        { frequency: 2000, gain: 3, q: 1.2, type: "peaking" },
        { frequency: 4000, gain: 1, q: 1, type: "peaking" },
        { frequency: 8000, gain: 2, q: 0.8, type: "peaking" },
        { frequency: 16000, gain: 1, q: 0.7, type: "highshelf" },
      ],
      "Hip-Hop/Rap": [
        { frequency: 32, gain: 4, q: 0.8, type: "lowshelf" },
        { frequency: 64, gain: 3, q: 1, type: "peaking" },
        { frequency: 125, gain: 2, q: 1, type: "peaking" },
        { frequency: 250, gain: 0, q: 1, type: "peaking" },
        { frequency: 500, gain: -1, q: 1.2, type: "peaking" },
        { frequency: 1000, gain: 2, q: 1, type: "peaking" },
        { frequency: 2000, gain: 3, q: 1, type: "peaking" },
        { frequency: 4000, gain: -1, q: 1.5, type: "peaking" },
        { frequency: 8000, gain: 1, q: 1, type: "peaking" },
        { frequency: 16000, gain: 0, q: 0.7, type: "highshelf" },
      ],
      "Jazz/Acoustic": [
        { frequency: 32, gain: 0, q: 1, type: "lowshelf" },
        { frequency: 64, gain: 1, q: 1, type: "peaking" },
        { frequency: 125, gain: 1, q: 1, type: "peaking" },
        { frequency: 250, gain: 2, q: 1, type: "peaking" },
        { frequency: 500, gain: 1, q: 1, type: "peaking" },
        { frequency: 1000, gain: 0, q: 1, type: "peaking" },
        { frequency: 2000, gain: 1, q: 1, type: "peaking" },
        { frequency: 4000, gain: -1, q: 1, type: "peaking" },
        { frequency: 8000, gain: 0, q: 1, type: "peaking" },
        { frequency: 16000, gain: 1, q: 1, type: "highshelf" },
      ],
      "Electronic/EDM": [
        { frequency: 32, gain: 4, q: 1, type: "lowshelf" },
        { frequency: 64, gain: 3, q: 1, type: "peaking" },
        { frequency: 125, gain: 1, q: 1, type: "peaking" },
        { frequency: 250, gain: -1, q: 1, type: "peaking" },
        { frequency: 500, gain: -2, q: 1, type: "peaking" },
        { frequency: 1000, gain: 0, q: 1, type: "peaking" },
        { frequency: 2000, gain: 1, q: 1, type: "peaking" },
        { frequency: 4000, gain: 2, q: 1, type: "peaking" },
        { frequency: 8000, gain: 3, q: 1, type: "peaking" },
        { frequency: 16000, gain: 2, q: 1, type: "highshelf" },
      ],
      Classical: [
        { frequency: 32, gain: 0, q: 1, type: "lowshelf" },
        { frequency: 64, gain: 0, q: 1, type: "peaking" },
        { frequency: 125, gain: 1, q: 1, type: "peaking" },
        { frequency: 250, gain: 1, q: 1, type: "peaking" },
        { frequency: 500, gain: 0, q: 1, type: "peaking" },
        { frequency: 1000, gain: 0, q: 1, type: "peaking" },
        { frequency: 2000, gain: 1, q: 1, type: "peaking" },
        { frequency: 4000, gain: 0, q: 1, type: "peaking" },
        { frequency: 8000, gain: 1, q: 1, type: "peaking" },
        { frequency: 16000, gain: 0, q: 1, type: "highshelf" },
      ],
      "Pop/Vocal": [
        { frequency: 32, gain: 1, q: 1, type: "lowshelf" },
        { frequency: 64, gain: 0, q: 1, type: "peaking" },
        { frequency: 125, gain: 0, q: 1, type: "peaking" },
        { frequency: 250, gain: 1, q: 1, type: "peaking" },
        { frequency: 500, gain: 2, q: 1, type: "peaking" },
        { frequency: 1000, gain: 3, q: 1, type: "peaking" },
        { frequency: 2000, gain: 2, q: 1, type: "peaking" },
        { frequency: 4000, gain: -1, q: 1, type: "peaking" },
        { frequency: 8000, gain: 1, q: 1, type: "peaking" },
        { frequency: 16000, gain: 0, q: 1, type: "highshelf" },
      ],
    }

    const bands = suggestions[genre] || suggestions["Pop/Vocal"]

    const result: EQSuggestion = {
      genre,
      confidence,
      bands,
      description,
    }

    return NextResponse.json(result)
  } catch (error) {
    console.error("Error processing audio:", error)
    return NextResponse.json(
      {
        error: "Failed to process audio file. Please try again.",
      },
      { status: 500 },
    )
  }
}
