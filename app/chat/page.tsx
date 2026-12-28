"use client"

import { useState, useEffect, useRef, useCallback } from "react"
import { Mic, MicOff, Volume2, VolumeX, Loader2, LogOut } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from "@/components/ui/card"
import { SatoLogo } from "@/components/sato-logo"
import { generateText, generateSpeech } from "@/app/actions"
import { limitHistory, type Message } from "@/lib/validation"
import { useAuth } from "@/context/auth-provider"
import { ThemeToggleButton } from "@/components/theme-toggle"

const SILENCE_CHECK_INTERVAL_MS = 300
const SPEECH_SILENCE_TIMEOUT_MS = 1500
const NO_SPEECH_IDLE_TIMEOUT_MS = 2000
const RECOGNITION_END_SILENCE_MS = 1000
const SPEECH_END_DELAY_MS = 1000
const NO_SPEECH_ERROR_TIMEOUT_MS = 3000

const ERROR_REPLY_TEXT = "Sorry, I encountered an error processing your request."

interface ChatMessage extends Message {
  id: string
}

interface VoiceSessionState {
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

// Pure voice-session state transitions (kept module-scoped so Next.js page exports stay valid)

function createInitialVoiceState(): VoiceSessionState {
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

function beginListeningSession(state: VoiceSessionState, now: number): VoiceSessionState {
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

function cancelListeningSession(state: VoiceSessionState): VoiceSessionState {
  return {
    ...state,
    isListening: false,
    speechDetected: false,
    baseTranscript: "",
    transcript: "",
  }
}

function recordTranscriptResult(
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

function preserveTranscriptForRestart(state: VoiceSessionState): VoiceSessionState {
  return {
    ...state,
    baseTranscript: state.transcript,
  }
}

function claimUtteranceForProcessing(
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

function finishProcessing(state: VoiceSessionState): VoiceSessionState {
  return {
    ...state,
    isProcessing: false,
  }
}

function evaluateSilenceCheck(state: VoiceSessionState, now: number): "none" | "process" | "stop-idle" {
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

function evaluateRecognitionEnd(state: VoiceSessionState, now: number): "none" | "process" | "restart" {
  if (!state.isListening || state.isProcessing || !state.speechDetected || !state.transcript.trim()) {
    return "none"
  }

  const silenceDuration = now - state.lastSpeechAt
  return silenceDuration > RECOGNITION_END_SILENCE_MS ? "process" : "restart"
}

function appendChatMessage(
  history: readonly ChatMessage[],
  message: ChatMessage,
): { messages: ChatMessage[]; apiMessages: Message[] } {
  const messages = [...history, message]
  // Trim the outgoing history to the limits the server enforces
  const apiMessages = limitHistory(messages.map(({ role, content }) => ({ role, content })))
  return { messages, apiMessages }
}

export default function Sato() {
  const { signOut } = useAuth()
  const [isListening, setIsListening] = useState(false)
  const [isPlaying, setIsPlaying] = useState(false)
  const [transcript, setTranscript] = useState("")
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [isProcessing, setIsProcessing] = useState(false)
  const [status, setStatus] = useState<"idle" | "listening" | "processing" | "speaking">("idle")
  const [recognitionSupported, setRecognitionSupported] = useState(true)

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const messagesRef = useRef<ChatMessage[]>([])
  const messageCounterRef = useRef<number>(0)
  const voiceStateRef = useRef<VoiceSessionState>(createInitialVoiceState())
  const silenceTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const speechEndTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const audioSourceRef = useRef<string | null>(null)
  const isMountedRef = useRef<boolean>(false)

  const createMessageId = useCallback(() => {
    messageCounterRef.current += 1
    return `msg-${messageCounterRef.current}`
  }, [])

  const clearSilenceTimer = useCallback(() => {
    if (silenceTimerRef.current !== null) {
      clearInterval(silenceTimerRef.current)
      silenceTimerRef.current = null
    }
  }, [])

  const clearSpeechEndTimer = useCallback(() => {
    if (speechEndTimerRef.current !== null) {
      clearTimeout(speechEndTimerRef.current)
      speechEndTimerRef.current = null
    }
  }, [])

  const clearListeningTimers = useCallback(() => {
    clearSilenceTimer()
    clearSpeechEndTimer()
  }, [clearSilenceTimer, clearSpeechEndTimer])

  const stopRecognition = useCallback((abort = false) => {
    const recognition = recognitionRef.current
    if (!recognition) return

    try {
      if (abort && typeof recognition.abort === "function") {
        recognition.abort()
      } else {
        recognition.stop()
      }
    } catch {
      // Ignore errors when stopping an inactive recognition instance
    }
  }, [])

  const playAudio = useCallback((source: string) => {
    const audio = audioRef.current
    if (!audio) {
      if (isMountedRef.current) {
        setStatus("idle")
      }
      return
    }

    audio.src = source
    audio.play().catch((error) => {
      console.error("Error playing audio:", error)
      if (isMountedRef.current) {
        setStatus("idle")
      }
    })
  }, [])

  const stopListeningIdle = useCallback(() => {
    clearListeningTimers()
    voiceStateRef.current = cancelListeningSession(voiceStateRef.current)
    stopRecognition()
    if (isMountedRef.current) {
      setIsListening(false)
      setTranscript("")
      setStatus("idle")
    }
  }, [clearListeningTimers, stopRecognition])

  const handleSendMessage = useCallback(
    async (utteranceText: string) => {
      const userMessage: ChatMessage = {
        id: createMessageId(),
        role: "user",
        content: utteranceText,
      }

      const { messages: withUserMessage, apiMessages } = appendChatMessage(
        messagesRef.current,
        userMessage,
      )
      messagesRef.current = withUserMessage
      audioSourceRef.current = null

      if (isMountedRef.current) {
        setMessages(withUserMessage)
        setIsProcessing(true)
      }

      let assistantReply: string
      try {
        assistantReply = await generateText(apiMessages)
      } catch (error) {
        console.error("Error generating response:", error)
        if (isMountedRef.current) {
          const errorAssistantMessage: ChatMessage = {
            id: createMessageId(),
            role: "assistant",
            content: ERROR_REPLY_TEXT,
          }
          const { messages: withError } = appendChatMessage(
            messagesRef.current,
            errorAssistantMessage,
          )
          messagesRef.current = withError
          setMessages(withError)
          setStatus("idle")
          setIsProcessing(false)
        }
        voiceStateRef.current = finishProcessing(voiceStateRef.current)
        return
      }

      if (!isMountedRef.current) {
        voiceStateRef.current = finishProcessing(voiceStateRef.current)
        return
      }

      const assistantMessage: ChatMessage = {
        id: createMessageId(),
        role: "assistant",
        content: assistantReply,
      }
      const { messages: withAssistantMessage } = appendChatMessage(
        messagesRef.current,
        assistantMessage,
      )
      messagesRef.current = withAssistantMessage
      setMessages(withAssistantMessage)

      try {
        const base64Audio = await generateSpeech(assistantReply)
        if (!isMountedRef.current) {
          return
        }

        const audioSource = `data:audio/mp3;base64,${base64Audio}`
        audioSourceRef.current = audioSource
        playAudio(audioSource)
      } catch (error) {
        console.error("Error generating speech:", error)
        if (isMountedRef.current) {
          setStatus("idle")
        }
      } finally {
        if (isMountedRef.current) {
          setIsProcessing(false)
        }
        voiceStateRef.current = finishProcessing(voiceStateRef.current)
      }
    },
    [createMessageId, playAudio],
  )

  const stopListeningAndProcess = useCallback(
    async (expectedUtteranceId?: number) => {
      const claim = claimUtteranceForProcessing(voiceStateRef.current, expectedUtteranceId)
      if (!claim.shouldStopListening) {
        return
      }

      voiceStateRef.current = claim.state
      clearListeningTimers()
      stopRecognition()

      if (isMountedRef.current) {
        setIsListening(false)
        setTranscript("")
      }

      if (claim.transcriptToSend) {
        if (isMountedRef.current) {
          setStatus("processing")
        }
        await handleSendMessage(claim.transcriptToSend)
      } else if (isMountedRef.current) {
        setStatus("idle")
      }
    },
    [clearListeningTimers, handleSendMessage, stopRecognition],
  )

  const startSilenceDetection = useCallback(() => {
    clearSilenceTimer()
    const utteranceId = voiceStateRef.current.utteranceId

    silenceTimerRef.current = setInterval(() => {
      if (!isMountedRef.current) {
        clearListeningTimers()
        return
      }

      const current = voiceStateRef.current
      if (current.utteranceId !== utteranceId) {
        clearSilenceTimer()
        return
      }

      const now = Date.now()
      const decision = evaluateSilenceCheck(current, now)
      if (decision === "process") {
        console.log(`Processing after ${now - current.lastSpeechAt}ms of silence`)
        void stopListeningAndProcess(utteranceId)
      } else if (decision === "stop-idle") {
        console.log("No speech detected for 2 seconds, stopping")
        stopListeningIdle()
      }
    }, SILENCE_CHECK_INTERVAL_MS)
  }, [clearListeningTimers, clearSilenceTimer, stopListeningAndProcess, stopListeningIdle])

  // Initialise audio element once
  useEffect(() => {
    if (typeof window === "undefined") return

    const audio = new Audio()
    audioRef.current = audio

    audio.onplay = () => {
      setIsPlaying(true)
      setStatus("speaking")
    }

    audio.onended = () => {
      setIsPlaying(false)
      setStatus("idle")
    }

    audio.onerror = () => {
      setIsPlaying(false)
      setStatus("idle")
    }

    return () => {
      audio.onplay = null
      audio.onended = null
      audio.onerror = null
      audio.pause()
      audio.src = ""
      if (audioRef.current === audio) {
        audioRef.current = null
      }
    }
  }, [])

  // Initialise speech recognition and attach long-lived handlers once on mount
  useEffect(() => {
    isMountedRef.current = true

    if (typeof window === "undefined") return

    const SpeechRecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRecognitionCtor) {
      setRecognitionSupported(false)
      return () => {
        isMountedRef.current = false
        clearListeningTimers()
      }
    }

    let recognition: SpeechRecognitionInstance | null = null
    try {
      recognition = new SpeechRecognitionCtor()
      recognition.continuous = true
      recognition.interimResults = true
      recognition.lang = "en-US"
      recognitionRef.current = recognition
      setRecognitionSupported(true)
    } catch (error) {
      console.error("Error initialising speech recognition:", error)
      setRecognitionSupported(false)
      return () => {
        isMountedRef.current = false
        clearListeningTimers()
      }
    }

    recognition.onstart = () => {
      if (!isMountedRef.current || !voiceStateRef.current.isListening) return
      console.log("Speech recognition started")
      // Preserve lastSpeechAt when restarting mid-utterance so silence detection still fires
      if (!voiceStateRef.current.speechDetected) {
        voiceStateRef.current = {
          ...voiceStateRef.current,
          lastSpeechAt: Date.now(),
        }
      }
    }

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      if (!isMountedRef.current) return

      const segments: string[] = []
      for (let i = 0; i < event.results.length; i++) {
        const segment = event.results[i]?.[0]?.transcript
        if (segment) {
          segments.push(segment)
        }
      }

      const { state: nextState, changed } = recordTranscriptResult(
        voiceStateRef.current,
        segments,
        Date.now(),
      )
      voiceStateRef.current = nextState

      if (changed) {
        // Cancel any pending post-speech timeout because the user is still speaking
        clearSpeechEndTimer()
        setTranscript(nextState.transcript)
        console.log("Speech detected:", nextState.transcript)
      }
    }

    recognition.onend = () => {
      if (!isMountedRef.current) return
      console.log("Speech recognition ended")

      const now = Date.now()
      const current = voiceStateRef.current
      const decision = evaluateRecognitionEnd(current, now)

      if (decision === "process") {
        console.log(`Silence duration at end: ${now - current.lastSpeechAt}ms`)
        console.log("Processing after speech end")
        void stopListeningAndProcess(current.utteranceId)
      } else if (decision === "restart") {
        console.log(`Silence duration at end: ${now - current.lastSpeechAt}ms`)
        voiceStateRef.current = preserveTranscriptForRestart(current)
        try {
          recognitionRef.current?.start()
        } catch (error) {
          console.error("Error restarting recognition:", error)
        }
      }
    }

    recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      if (!isMountedRef.current) return

      if (event.error === "aborted") {
        // Often triggered when stopping or restarting quickly
        return
      }

      if (event.error === "no-speech") {
        const current = voiceStateRef.current
        const silenceDuration = Date.now() - current.lastSpeechAt
        if (
          silenceDuration > NO_SPEECH_ERROR_TIMEOUT_MS &&
          current.isListening &&
          !current.isProcessing
        ) {
          console.log("No speech detected for 3 seconds, stopping")
          void stopListeningAndProcess(current.utteranceId)
        }
        return
      }

      console.error("Speech recognition error:", event.error)

      if (voiceStateRef.current.isListening) {
        stopListeningIdle()
      }
    }

    recognition.onspeechend = () => {
      if (!isMountedRef.current) return
      console.log("Speech ended event")

      const current = voiceStateRef.current
      if (
        current.isListening &&
        current.speechDetected &&
        current.transcript.trim() &&
        !current.isProcessing
      ) {
        console.log("Processing after speech ended event")
        clearSpeechEndTimer()
        const utteranceId = current.utteranceId
        speechEndTimerRef.current = setTimeout(() => {
          speechEndTimerRef.current = null
          void stopListeningAndProcess(utteranceId)
        }, SPEECH_END_DELAY_MS)
      }
    }

    return () => {
      isMountedRef.current = false
      clearListeningTimers()
      voiceStateRef.current = cancelListeningSession(voiceStateRef.current)

      if (recognition) {
        recognition.onstart = null
        recognition.onresult = null
        recognition.onend = null
        recognition.onerror = null
        recognition.onspeechend = null
        try {
          if (typeof recognition.abort === "function") {
            recognition.abort()
          } else {
            recognition.stop()
          }
        } catch {
          // Ignore errors when stopping an inactive recognition instance
        }
      }

      if (recognitionRef.current === recognition) {
        recognitionRef.current = null
      }
    }
  }, [clearListeningTimers, clearSpeechEndTimer, stopListeningAndProcess, stopListeningIdle])

  // Scroll to bottom when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [messages])

  const startListening = () => {
    if (!recognitionSupported || !recognitionRef.current) {
      return
    }

    const current = voiceStateRef.current
    if (current.isListening || current.isProcessing) {
      return
    }

    clearListeningTimers()
    voiceStateRef.current = beginListeningSession(current, Date.now())
    setTranscript("")
    setIsListening(true)
    setStatus("listening")

    try {
      recognitionRef.current.start()
      startSilenceDetection()
    } catch (error) {
      console.error("Error starting recognition:", error)
      voiceStateRef.current = cancelListeningSession(voiceStateRef.current)
      setIsListening(false)
      setStatus("idle")
    }
  }

  const toggleAudio = () => {
    if (isPlaying && audioRef.current) {
      audioRef.current.pause()
      audioRef.current.currentTime = 0
      setIsPlaying(false)
      setStatus("idle")
    } else if (audioSourceRef.current) {
      playAudio(audioSourceRef.current)
    } else if (messagesRef.current.length > 0) {
      // If no audio source is cached, regenerate speech for the last assistant message
      const lastAssistantMessage = [...messagesRef.current]
        .reverse()
        .find((m) => m.role === "assistant")
      if (lastAssistantMessage) {
        setStatus("processing")
        generateSpeech(lastAssistantMessage.content)
          .then((base64Audio) => {
            if (!isMountedRef.current) return
            const audioSource = `data:audio/mp3;base64,${base64Audio}`
            audioSourceRef.current = audioSource
            playAudio(audioSource)
          })
          .catch((error) => {
            console.error("Error regenerating speech:", error)
            if (isMountedRef.current) {
              setStatus("idle")
            }
          })
      }
    }
  }

  const getStatusText = () => {
    switch (status) {
      case "listening":
        return "Listening..."
      case "processing":
        return "Processing..."
      case "speaking":
        return "Speaking..."
      default:
        return "Ready"
    }
  }

  const handleLogout = async () => {
    clearListeningTimers()
    if (voiceStateRef.current.isListening) {
      voiceStateRef.current = cancelListeningSession(voiceStateRef.current)
      setIsListening(false)
      setTranscript("")
      setStatus("idle")
    }
    stopRecognition(true)

    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current.currentTime = 0
      setIsPlaying(false)
    }

    await signOut()
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-between p-4 md:p-24">
      <div className="absolute top-4 right-4 flex space-x-2">
        <ThemeToggleButton />
        <Button variant="outline" size="icon" onClick={handleLogout} aria-label="Log out">
          <LogOut className="h-[1.2rem] w-[1.2rem]" />
        </Button>
      </div>

      <Card className="w-full max-w-3xl h-[80vh] flex flex-col">
        <CardHeader className="bg-gradient-to-r from-neutral-800 to-neutral-900 text-white rounded-t-lg">
          <div className="flex flex-col items-center justify-center">
            <div className="text-white">
              <SatoLogo />
            </div>
            <CardDescription className="text-white/80 mt-1">{getStatusText()}</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="flex-grow overflow-auto p-4">
          <div className="space-y-4">
            {messages.length === 0 ? (
              <div className="text-center text-muted-foreground py-8">
                {recognitionSupported
                  ? "Press the microphone button and start speaking"
                  : "Speech recognition is not supported in your browser. Please try Chrome, Edge, or Safari."}
              </div>
            ) : (
              messages.map((message) => (
                <div key={message.id} className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}>
                  <div
                    className={`max-w-[80%] rounded-lg p-3 ${
                      message.role === "user" ? "bg-primary text-primary-foreground" : "bg-muted"
                    }`}
                  >
                    {message.content}
                  </div>
                </div>
              ))
            )}
            {isProcessing && (
              <div className="flex justify-start">
                <div className="max-w-[80%] rounded-lg p-3 bg-muted">
                  <div className="flex space-x-2">
                    <div className="w-2 h-2 rounded-full bg-muted-foreground animate-bounce"></div>
                    <div
                      className="w-2 h-2 rounded-full bg-muted-foreground animate-bounce"
                      style={{ animationDelay: "0.2s" }}
                    ></div>
                    <div
                      className="w-2 h-2 rounded-full bg-muted-foreground animate-bounce"
                      style={{ animationDelay: "0.4s" }}
                    ></div>
                  </div>
                </div>
              </div>
            )}
            {isListening && (
              <div className="flex justify-end">
                <div className="max-w-[80%] rounded-lg p-3 bg-primary text-primary-foreground">
                  {transcript || "Listening..."}
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>
        </CardContent>
        <CardFooter className="border-t p-4">
          <div className="flex w-full items-center justify-center space-x-4">
            <Button
              variant={isListening ? "destructive" : "default"}
              size="icon"
              onClick={isListening ? () => void stopListeningAndProcess() : startListening}
              disabled={status === "processing" || status === "speaking" || !recognitionSupported}
              className="h-16 w-16 rounded-full"
            >
              {isListening ? (
                <MicOff className="h-8 w-8" />
              ) : status === "processing" ? (
                <Loader2 className="h-8 w-8 animate-spin" />
              ) : (
                <Mic className="h-8 w-8" />
              )}
            </Button>

            {messages.length > 0 && (
              <Button
                variant="outline"
                size="icon"
                onClick={toggleAudio}
                disabled={status === "processing" || status === "listening"}
                className="h-12 w-12 rounded-full"
              >
                {isPlaying ? <VolumeX className="h-6 w-6" /> : <Volume2 className="h-6 w-6" />}
              </Button>
            )}
          </div>
        </CardFooter>
      </Card>
    </div>
  )
}
