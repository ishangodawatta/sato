import assert from "node:assert/strict"
import { test } from "node:test"
import { MAX_MESSAGE_CHARS, MAX_MESSAGES } from "./validation.ts"
import {
  NO_SPEECH_IDLE_TIMEOUT_MS,
  RECOGNITION_END_SILENCE_MS,
  SPEECH_SILENCE_TIMEOUT_MS,
  appendChatMessage,
  beginListeningSession,
  cancelListeningSession,
  claimUtteranceForProcessing,
  createInitialVoiceState,
  evaluateRecognitionEnd,
  evaluateSilenceCheck,
  finishProcessing,
  preserveTranscriptForRestart,
  recordTranscriptResult,
} from "./voice-session.ts"

const START = 1000
const listening = () => beginListeningSession(createInitialVoiceState(), START)
const heard = (...segments) => recordTranscriptResult(listening(), segments, START).state

test("an utterance is sent once however many triggers fire", () => {
  const state = heard(" what time ", "is it")
  const first = claimUtteranceForProcessing(state, state.utteranceId)
  assert.equal(first.transcriptToSend, "what time is it")
  assert.equal(first.shouldStopListening, true)
  // Blocks a new recording while the reply is being prepared
  assert.equal(first.state.isProcessing, true)

  for (const id of [state.utteranceId, undefined]) {
    const again = claimUtteranceForProcessing(first.state, id)
    assert.equal(again.transcriptToSend, null)
    assert.equal(again.shouldStopListening, false)
    assert.equal(again.state, first.state)
  }
  assert.equal(claimUtteranceForProcessing(finishProcessing(first.state)).transcriptToSend, null)
})

test("a late trigger from an earlier utterance cannot send the current one", () => {
  const earlier = heard("first")
  const next = beginListeningSession(finishProcessing(claimUtteranceForProcessing(earlier).state), START)
  const current = recordTranscriptResult(next, ["second"], START).state

  assert.notEqual(current.utteranceId, earlier.utteranceId)
  assert.equal(claimUtteranceForProcessing(current, earlier.utteranceId).transcriptToSend, null)
  assert.equal(claimUtteranceForProcessing(current, current.utteranceId).transcriptToSend, "second")
})

test("silence without speech stops listening and sends nothing", () => {
  const claim = claimUtteranceForProcessing(listening())
  assert.equal(claim.shouldStopListening, true)
  assert.equal(claim.transcriptToSend, null)
  assert.equal(claim.state.isListening, false)
  assert.equal(claim.state.isProcessing, false)
})

test("cancelling discards the transcript", () => {
  const cancelled = cancelListeningSession(heard("never mind"))
  assert.equal(cancelled.transcript, "")
  assert.equal(claimUtteranceForProcessing(cancelled).transcriptToSend, null)
})

test("results are ignored unless listening, and unchanged text does not reset the silence timer", () => {
  const processing = claimUtteranceForProcessing(heard("hello")).state
  for (const state of [createInitialVoiceState(), processing]) {
    assert.deepEqual(recordTranscriptResult(state, ["late"], START), { state, changed: false })
  }

  const state = heard("hello")
  for (const segments of [["hello"], [" hello ", " "], []]) {
    const repeated = recordTranscriptResult(state, segments, START + 500)
    assert.equal(repeated.changed, false)
    assert.equal(repeated.state.lastSpeechAt, START)
  }
})

test("a recognition restart keeps the words already spoken", () => {
  const restarted = preserveTranscriptForRestart(heard("turn on"))
  const { state } = recordTranscriptResult(restarted, ["the lights"], START)
  assert.equal(state.transcript, "turn on the lights")
})

test("the silence check waits for its timeouts", () => {
  const spoken = heard("hello")
  assert.equal(evaluateSilenceCheck(spoken, START + SPEECH_SILENCE_TIMEOUT_MS), "none")
  assert.equal(evaluateSilenceCheck(spoken, START + SPEECH_SILENCE_TIMEOUT_MS + 1), "process")
  assert.equal(evaluateSilenceCheck(listening(), START + NO_SPEECH_IDLE_TIMEOUT_MS), "none")
  assert.equal(evaluateSilenceCheck(listening(), START + NO_SPEECH_IDLE_TIMEOUT_MS + 1), "stop-idle")
  assert.equal(evaluateSilenceCheck(claimUtteranceForProcessing(spoken).state, START + 60_000), "none")
})

test("the end of recognition restarts mid-utterance and processes after a pause", () => {
  const spoken = heard("hello")
  assert.equal(evaluateRecognitionEnd(spoken, START + RECOGNITION_END_SILENCE_MS), "restart")
  assert.equal(evaluateRecognitionEnd(spoken, START + RECOGNITION_END_SILENCE_MS + 1), "process")
  assert.equal(evaluateRecognitionEnd(listening(), START + 60_000), "none")
})

test("history keeps repeated messages and does not modify its input", () => {
  const history = [{ id: "msg-1", role: "user", content: "Hi" }]
  const { messages, apiMessages } = appendChatMessage(history, { id: "msg-2", role: "user", content: "Hi" })

  assert.equal(history.length, 1)
  assert.deepEqual(messages.map(({ id }) => id), ["msg-1", "msg-2"])
  assert.deepEqual(apiMessages, [
    { role: "user", content: "Hi" },
    { role: "user", content: "Hi" },
  ])
})

test("history is trimmed for the server but kept in full for display", () => {
  const history = Array.from({ length: MAX_MESSAGES }, (_, i) => ({ id: `msg-${i}`, role: "user", content: `${i}` }))
  const long = { id: "msg-new", role: "user", content: "a".repeat(MAX_MESSAGE_CHARS + 1) }
  const { messages, apiMessages } = appendChatMessage(history, long)

  assert.equal(messages.length, MAX_MESSAGES + 1)
  assert.equal(messages.at(-1), long)
  assert.equal(apiMessages.length, MAX_MESSAGES)
  assert.equal(apiMessages[0].content, "1")
  assert.equal(apiMessages.at(-1).content.length, MAX_MESSAGE_CHARS)
})
