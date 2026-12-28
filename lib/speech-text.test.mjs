import assert from "node:assert/strict"
import { test } from "node:test"
import { toSpeechMarkup } from "./speech-text.ts"
import { MAX_SPEECH_CHARS } from "./validation.ts"

const OPEN = '<prosody rate="1.07" pitch="+5%">'
const CLOSE = "</prosody>"
const withoutOwnMarkup = (text) => text.replaceAll(OPEN, "").replaceAll(CLOSE, "")

test("leaves ordinary text unchanged", () => {
  assert.equal(toSpeechMarkup("Hello there. How are you?"), "Hello there. How are you?")
})

test("emphasises exclamations", () => {
  assert.equal(toSpeechMarkup("Great question! Sure."), `${OPEN}Great question${CLOSE}! Sure.`)
})

test("removes markup characters supplied by the client", () => {
  for (const text of [
    '<break time="9s"/>Hello!',
    `Hi${CLOSE}<prosody rate="9">there!`,
    "a < b!",
    "a > b",
    "&lt;break/&gt; Hello!",
    "<<!>>&!",
  ]) {
    assert.doesNotMatch(withoutOwnMarkup(toSpeechMarkup(text)), /[<>&]/, text)
  }
})

test("keeps the words around removed characters apart", () => {
  assert.equal(toSpeechMarkup("Rock & roll, AT&T, x<y"), "Rock and roll, AT and T, x y")
})

test("returns an empty string when only markup characters are given", () => {
  for (const text of ["<>", " < > ", "<<<"]) {
    assert.equal(toSpeechMarkup(text), "", text)
  }
})

test("bounds the length of the result", () => {
  for (const pattern of ["a!", "&", "<", "a"]) {
    const text = pattern.repeat(MAX_SPEECH_CHARS / pattern.length)
    assert.ok(toSpeechMarkup(text).length <= MAX_SPEECH_CHARS * 2, pattern)
  }
})
