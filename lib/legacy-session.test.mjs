import assert from "node:assert/strict"
import { test } from "node:test"
import { removeLegacySessions } from "./legacy-session.ts"

function fakeStorage(...keys) {
  const items = new Set(keys)
  return {
    get length() {
      return items.size
    },
    key: (index) => [...items][index] ?? null,
    removeItem: (key) => items.delete(key),
    keys: () => [...items],
  }
}

test("removes every old Supabase session and nothing else", () => {
  const storage = fakeStorage(
    "sb-abc-auth-token",
    "sb-abc-auth-token-code-verifier",
    "theme",
    "sb-def-auth-token",
    "my-sb-abc-auth-token",
    "sb-abc-auth-token-notes",
  )
  removeLegacySessions(storage)
  assert.deepEqual(storage.keys(), ["theme", "my-sb-abc-auth-token", "sb-abc-auth-token-notes"])
})
