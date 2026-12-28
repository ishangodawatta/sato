import { z } from "zod"

// Each request sends the whole conversation, so these limits bound the cost of
// one call: at most 20 x 2,000 characters of input.
export const MAX_MESSAGES = 20
export const MAX_MESSAGE_CHARS = 2000
export const MAX_SPEECH_CHARS = 2500

// "system" is deliberately absent: only the server may set the system prompt.
const messageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(MAX_MESSAGE_CHARS),
})

export type Message = z.infer<typeof messageSchema>

export const messagesSchema = z.array(messageSchema).min(1).max(MAX_MESSAGES)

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
