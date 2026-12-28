// Run with: node --test lib/supabase/env.test.mjs (Node 22.18 or later)
import assert from "node:assert/strict"
import { afterEach, test } from "node:test"
import { getSupabaseEnv } from "./env.ts"

const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const originalKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

afterEach(() => {
  if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL
  else process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl

  if (originalKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalKey
})

test("throws naming both variables when neither is set", () => {
  delete process.env.NEXT_PUBLIC_SUPABASE_URL
  delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  assert.throws(getSupabaseEnv, /NEXT_PUBLIC_SUPABASE_URL.*NEXT_PUBLIC_SUPABASE_ANON_KEY/)
})

test("throws naming the single missing or blank variable", () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co"
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "   "

  assert.throws(getSupabaseEnv, /NEXT_PUBLIC_SUPABASE_ANON_KEY/)
})

test("returns trimmed values when both variables are set", () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = " https://example.supabase.co "
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = " test-anon-key "

  assert.deepEqual(getSupabaseEnv(), {
    url: "https://example.supabase.co",
    anonKey: "test-anon-key",
  })
})
