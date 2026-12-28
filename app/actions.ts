"use server"

import { generateText as aiGenerateText } from "ai"
import { openai } from "@ai-sdk/openai"
import type { VoiceSettings } from "elevenlabs/api"
import type { ZodType } from "zod"
import { getAuthState } from "@/lib/auth"
import { toSpeechMarkup } from "@/lib/speech-text"
import { type Message, messagesSchema, speechTextSchema } from "@/lib/validation"

const SYSTEM_PROMPT =
  "You are Sato, a helpful and friendly voice assistant. Keep your responses concise and conversational. Use a lively, positive tone that's engaging without being over-the-top. Add a touch of enthusiasm to your responses and occasionally use expressions like 'Great question!' to sound more engaging. Limit your responses to 2-3 sentences when possible."

// Why the user was refused is returned, not thrown, because Next.js hides the
// messages of thrown errors from the browser in production.
export type ActionResult = { status: "ok"; value: string } | { status: "unauthenticated" | "unavailable" }

// Server actions are public HTTP endpoints. Each one must check the user and
// validate its arguments at run time; the TypeScript types are not enforced.

export async function generateText(messages: Message[]): Promise<ActionResult> {
  const { status } = await getAuthState()
  if (status !== "authenticated") return { status }

  const conversation = parseInput(messagesSchema, messages)

  try {
    // Generate response using conversation history
    const response = await aiGenerateText({
      model: openai("gpt-4o"),
      system: SYSTEM_PROMPT,
      messages: conversation,
      maxTokens: 300,
    })

    return { status: "ok", value: response.text }
  } catch (error) {
    console.error("Error generating text:", error)
    return { status: "ok", value: "Sorry, I encountered an error processing your request." }
  }
}

/** The value is base64 audio, or empty if the text has nothing to speak. */
export async function generateSpeech(text: string): Promise<ActionResult> {
  const { status } = await getAuthState()
  if (status !== "authenticated") return { status }

  const speechMarkup = toSpeechMarkup(parseInput(speechTextSchema, text))
  if (!speechMarkup) return { status: "ok", value: "" }

  try {
    // Use Adam voice - more lively male voice with good balance
    const VOICE_ID = "pNInz6obpgDQGcFmaJgB" // Adam - energetic but natural male voice
    const API_KEY = process.env.ELEVENLABS_API_KEY

    if (!API_KEY) {
      throw new Error("ELEVENLABS_API_KEY is not defined")
    }

    // Voice settings optimized for lively but natural delivery
    const voiceSettings: VoiceSettings = {
      stability: 0.4, // Slightly lower stability for more expressiveness
      similarity_boost: 0.75,
    }

    // Add moderate voice modulation for more lively sound
    const modulation = {
      rate: 1.05, // Slightly faster speech rate (5% faster)
      pitch: 1.02, // Slightly higher pitch (2% higher)
      optimize_streaming_latency: 4,
    }

    // Make a direct fetch request to the ElevenLabs API
    const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE_ID}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "xi-api-key": API_KEY,
      },
      body: JSON.stringify({
        text: speechMarkup,
        model_id: "eleven_turbo_v2",
        voice_settings: voiceSettings,
        ...modulation,
      }),
    })

    if (!response.ok) {
      const errorText = await response.text()
      throw new Error(`ElevenLabs API error: ${response.status} ${errorText}`)
    }

    // Get the audio data as an ArrayBuffer
    const audioData = await response.arrayBuffer()

    // Convert to base64
    const base64Audio = Buffer.from(audioData).toString("base64")

    return { status: "ok", value: base64Audio }
  } catch (error) {
    console.error("Error generating speech:", error)
    // The detail stays in the server log; upstream errors must not reach the client.
    throw new Error("Failed to generate speech")
  }
}

function parseInput<T>(schema: ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input)
  if (!result.success) throw new Error("Invalid input")
  return result.data
}
