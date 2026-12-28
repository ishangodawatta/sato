"use server"

import { generateText as aiGenerateText } from "ai"
import { openai } from "@ai-sdk/openai"
import type { VoiceSettings } from "elevenlabs/api"
import type { ZodType } from "zod"
import { getAuthenticatedUser } from "@/lib/auth"
import { type Message, MAX_SPEECH_CHARS, messagesSchema, speechTextSchema } from "@/lib/validation"

const SYSTEM_PROMPT =
  "You are Sato, a helpful and friendly voice assistant. Keep your responses concise and conversational. Use a lively, positive tone that's engaging without being over-the-top. Add a touch of enthusiasm to your responses and occasionally use expressions like 'Great question!' to sound more engaging. Limit your responses to 2-3 sentences when possible."

// Server actions are public HTTP endpoints. Each one must check the user and
// validate its arguments at run time; the TypeScript types are not enforced.

export async function generateText(messages: Message[]): Promise<string> {
  await requireUser()
  const conversation = parseInput(messagesSchema, messages)

  try {
    // Generate response using conversation history
    const response = await aiGenerateText({
      model: openai("gpt-4o"),
      system: SYSTEM_PROMPT,
      messages: conversation,
      maxTokens: 300,
    })

    return response.text
  } catch (error) {
    console.error("Error generating text:", error)
    return "Sorry, I encountered an error processing your request."
  }
}

export async function generateSpeech(text: string): Promise<string> {
  await requireUser()
  const speechText = parseInput(speechTextSchema, text)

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

    // Add light emphasis to make speech more engaging
    const enhancedText = addLightEmphasis(speechText)

    // Make a direct fetch request to the ElevenLabs API
    const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE_ID}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "xi-api-key": API_KEY,
      },
      body: JSON.stringify({
        text: enhancedText,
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

    return base64Audio
  } catch (error) {
    console.error("Error generating speech:", error)
    // The detail stays in the server log; upstream errors must not reach the client.
    throw new Error("Failed to generate speech")
  }
}

async function requireUser(): Promise<void> {
  if (!(await getAuthenticatedUser())) throw new Error("Unauthorised")
}

function parseInput<T>(schema: ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input)
  if (!result.success) throw new Error("Invalid input")
  return result.data
}

// Add a new function for light emphasis
function addLightEmphasis(text: string): string {
  // Don't modify text that already has SSML tags
  if (text.includes("<") && text.includes(">")) {
    return text
  }

  // Add subtle emphasis to sentences ending with exclamation marks
  const enhancedText = text.replace(/([^!]+)(!+)/g, '<prosody rate="1.07" pitch="+5%">$1</prosody>$2')

  // Many short exclamations can multiply the length, so fall back to plain text
  return enhancedText.length <= MAX_SPEECH_CHARS * 2 ? enhancedText : text
}
