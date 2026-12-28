import { limitHistory, type Message } from "./validation.ts"

// Pure state transitions for the voice chat, kept apart from React and the browser
// speech API so that they can be tested.

export const SPEECH_SILENCE_TIMEOUT_MS = 1500
export const NO_SPEECH_IDLE_TIMEOUT_MS = 2000
export const RECOGNITION_END_SILENCE_MS = 1000

export interface ChatMessage extends Message {
  id: string
}

export interface VoiceSessionState {
  utteranceId: number
  isListening: boolean
  isProcessing: boolean
  speechDetected: boolean
  baseTranscript: string
  transcript: string
  lastSpeechAt: number
}

interface TranscriptUpdateResult {
  state: VoiceSessionState
  changed: boolean
}

interface UtteranceClaimResult {
  state: VoiceSessionState
  shouldStopListening: boolean
  transcriptToSend: string | null
}

export function createInitialVoiceState(): VoiceSessionState {
  return {
    utteranceId: 0,
    isListening: false,
    isProcessing: false,
    speechDetected: false,
    baseTranscript: "",
    transcript: "",
    lastSpeechAt: 0,
  }
}

export function beginListeningSession(state: VoiceSessionState, now: number): VoiceSessionState {
  return {
    utteranceId: state.utteranceId + 1,
    isListening: true,
    isProcessing: false,
    speechDetected: false,
    baseTranscript: "",
    transcript: "",
    lastSpeechAt: now,
  }
}

export function cancelListeningSession(state: VoiceSessionState): VoiceSessionState {
  return {
    ...state,
    isListening: false,
    speechDetected: false,
    baseTranscript: "",
    transcript: "",
  }
}

export function recordTranscriptResult(
  state: VoiceSessionState,
  segments: readonly string[],
  now: number,
): TranscriptUpdateResult {
  if (!state.isListening || state.isProcessing) {
    return { state, changed: false }
  }

  const parts: string[] = []
  const trimmedBase = state.baseTranscript.trim()
  if (trimmedBase) {
    parts.push(trimmedBase)
  }

  for (const segment of segments) {
    const trimmed = segment.trim()
    if (trimmed) {
      parts.push(trimmed)
    }
  }

  const nextTranscript = parts.join(" ")
  if (!nextTranscript || nextTranscript === state.transcript) {
    return { state, changed: false }
  }

  return {
    state: {
      ...state,
      transcript: nextTranscript,
      lastSpeechAt: now,
      speechDetected: true,
    },
    changed: true,
  }
}

export function preserveTranscriptForRestart(state: VoiceSessionState): VoiceSessionState {
  return {
    ...state,
    baseTranscript: state.transcript,
  }
}

export function claimUtteranceForProcessing(
  state: VoiceSessionState,
  expectedUtteranceId?: number,
): UtteranceClaimResult {
  if (expectedUtteranceId !== undefined && state.utteranceId !== expectedUtteranceId) {
    return { state, shouldStopListening: false, transcriptToSend: null }
  }

  if (!state.isListening || state.isProcessing) {
    return { state, shouldStopListening: false, transcriptToSend: null }
  }

  const trimmed = state.transcript.trim()
  if (trimmed.length > 0) {
    return {
      state: {
        ...state,
        isListening: false,
        isProcessing: true,
        baseTranscript: "",
        transcript: "",
      },
      shouldStopListening: true,
      transcriptToSend: trimmed,
    }
  }

  return {
    state: {
      ...state,
      isListening: false,
      isProcessing: false,
      speechDetected: false,
      baseTranscript: "",
      transcript: "",
    },
    shouldStopListening: true,
    transcriptToSend: null,
  }
}

export function finishProcessing(state: VoiceSessionState): VoiceSessionState {
  return {
    ...state,
    isProcessing: false,
  }
}

export function evaluateSilenceCheck(state: VoiceSessionState, now: number): "none" | "process" | "stop-idle" {
  if (!state.isListening || state.isProcessing) {
    return "none"
  }

  const silenceDuration = now - state.lastSpeechAt
  const hasTranscript = state.transcript.trim().length > 0

  if (hasTranscript && state.speechDetected && silenceDuration > SPEECH_SILENCE_TIMEOUT_MS) {
    return "process"
  }

  if (!hasTranscript && silenceDuration > NO_SPEECH_IDLE_TIMEOUT_MS) {
    return "stop-idle"
  }

  return "none"
}

export function evaluateRecognitionEnd(state: VoiceSessionState, now: number): "none" | "process" | "restart" {
  if (!state.isListening || state.isProcessing || !state.speechDetected || !state.transcript.trim()) {
    return "none"
  }

  const silenceDuration = now - state.lastSpeechAt
  return silenceDuration > RECOGNITION_END_SILENCE_MS ? "process" : "restart"
}

export function appendChatMessage(
  history: readonly ChatMessage[],
  message: ChatMessage,
): { messages: ChatMessage[]; apiMessages: Message[] } {
  const messages = [...history, message]
  // Trim the outgoing history to the limits the server enforces
  const apiMessages = limitHistory(messages.map(({ role, content }) => ({ role, content })))
  return { messages, apiMessages }
}
