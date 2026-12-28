import { z } from "zod"

// Each request sends the whole conversation, so these limits bound the cost of
// one call: at most 20 x 2,000 characters of input.
export const MAX_MESSAGES = 20
export const MAX_MESSAGE_CHARS = 2000
export const MAX_SPEECH_CHARS = 2500

export const MAX_AUDIO_FILE_BYTES = 50 * 1024 * 1024
export const MAX_AUDIO_FILENAME_CHARS = 512
export const MAX_AUDIO_MIME_CHARS = 128

export const VALID_AUDIO_MIME_TYPES = [
  "audio/mpeg",
  "audio/wav",
  "audio/x-wav",
  "audio/mp3",
  "audio/wave",
] as const

export const VALID_AUDIO_EXTENSIONS = [".mp3", ".wav"] as const

export function isSupportedAudioFile(name: string, type: string): boolean {
  const baseMime = type.split(";")[0]?.trim().toLowerCase() ?? ""
  if ((VALID_AUDIO_MIME_TYPES as readonly string[]).includes(baseMime)) {
    return true
  }
  const lowerName = name.trim().toLowerCase()
  return VALID_AUDIO_EXTENSIONS.some((ext) => lowerName.endsWith(ext))
}

/**
 * Chooses which of several dropped files to use: the first supported audio file,
 * or else the first file, so that the caller can explain why it was rejected.
 */
export function pickAudioFile<T extends { name: string; type: string }>(files: readonly T[]): T | undefined {
  return files.find(({ name, type }) => isSupportedAudioFile(name, type)) ?? files[0]
}

export const eqAudioMetadataSchema = z
  .object({
    name: z.string().trim().min(1, "Audio file name is required.").max(MAX_AUDIO_FILENAME_CHARS),
    size: z
      .number()
      .int("Audio file size must be a whole number of bytes.")
      .positive("Audio file must not be empty.")
      .max(MAX_AUDIO_FILE_BYTES, "File too large. Maximum size is 50MB."),
    type: z.string().trim().max(MAX_AUDIO_MIME_CHARS).default(""),
  })
  .refine((data) => isSupportedAudioFile(data.name, data.type), {
    message: "Invalid file type. Please upload MP3 or WAV files.",
    path: ["type"],
  })

export type EQAudioMetadata = z.infer<typeof eqAudioMetadataSchema>

// "system" is deliberately absent: only the server may set the system prompt.
const messageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(MAX_MESSAGE_CHARS),
})

export type Message = z.infer<typeof messageSchema>

// Zod 3 parses every element of an array even when it is too long, so check the
// length first. pipe() stops here if the check fails.
export const messagesSchema = z
  .custom<Message[]>((value) => Array.isArray(value) && value.length >= 1 && value.length <= MAX_MESSAGES, {
    message: `Expected between 1 and ${MAX_MESSAGES} messages.`,
  })
  .pipe(z.array(messageSchema))

export const speechTextSchema = z.string().trim().min(1).max(MAX_SPEECH_CHARS)

/**
 * Trims a conversation to the most recent messages that the server will accept,
 * so that a long chat loses its oldest context instead of being rejected.
 */
export function limitHistory(messages: Message[]): Message[] {
  return messages
    .map(({ role, content }) => ({ role, content: content.trim().slice(0, MAX_MESSAGE_CHARS) }))
    .filter(({ content }) => content.length > 0)
    .slice(-MAX_MESSAGES)
}
