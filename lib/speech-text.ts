import { MAX_SPEECH_CHARS } from "./validation.ts"

/**
 * Prepares text for ElevenLabs, which interprets some markup in its input.
 *
 * The markup characters are removed rather than escaped, so that the result does
 * not depend on whether the voice model decodes entities or reads them aloud.
 * Returns an empty string if nothing else is left.
 */
export function toSpeechMarkup(text: string): string {
  const plain = stripMarkup(text)

  // Speak exclamations with slightly more energy
  const emphasised = plain.replace(/([^!]+)(!+)/g, '<prosody rate="1.07" pitch="+5%">$1</prosody>$2')

  // Many short exclamations can multiply the length, so fall back to plain text
  return emphasised.length <= MAX_SPEECH_CHARS * 2 ? emphasised : plain
}

function stripMarkup(text: string): string {
  return text
    .replace(/[<>]/g, " ")
    .replace(/&/g, " and ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_SPEECH_CHARS) // " and " is longer than the "&" it replaces
}
