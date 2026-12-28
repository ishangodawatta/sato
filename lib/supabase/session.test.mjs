import assert from "node:assert/strict"
import { afterEach, beforeEach, mock, test } from "node:test"
import { checkSession } from "./session.ts"

const TIME_LIMIT_MS = 300
const COOKIE = "sb-project-auth-token"
const USER = { id: "user-1", aud: "authenticated" }
const NOW = Math.floor(Date.now() / 1000)

const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url")
const accessToken = (name) => `${encode({ alg: "HS256" })}.${encode({ name, exp: NOW + 3600 })}.c2ln`
const session = (name, expiresAt) => ({
  access_token: accessToken(name),
  refresh_token: `refresh-${name}`,
  token_type: "bearer",
  expires_in: 3600,
  expires_at: expiresAt,
  user: USER,
})
const cookies = (expiresAt) => [
  { name: "theme", value: "dark" },
  { name: COOKIE, value: `base64-${encode(session("old", expiresAt))}` },
]
const current = () => cookies(NOW + 3600)
const expired = () => cookies(NOW - 60)

const json = (status, body) => async () => Response.json(body, { status })
const error = (status) => json(status, { code: status, msg: "error" })
const hang = (init) =>
  new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(init.signal.reason)))

const variables = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY"]
const originals = variables.map((name) => process.env[name])
let requests

/** Answers the user and token (refresh) endpoints of a fake Auth server. */
function authServer({ user = json(200, USER), token = json(200, session("new", NOW + 3600)) }) {
  requests = []
  mock.method(globalThis, "fetch", (input, init) => {
    const isRefresh = String(input).includes("/token")
    requests.push(isRefresh ? "token" : "user")
    return (isRefresh ? token : user)(init)
  })
}

async function timedCheck(requestCookies) {
  const start = performance.now()
  const result = await checkSession(requestCookies, TIME_LIMIT_MS)
  return { ...result, elapsed: performance.now() - start }
}

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://project.example.com"
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon-key"
  mock.method(console, "error", () => {})
})

afterEach(() => {
  mock.restoreAll()
  variables.forEach((name, i) => {
    if (originals[i] === undefined) delete process.env[name]
    else process.env[name] = originals[i]
  })
})

test("accepts a user confirmed by the Auth server", async () => {
  authServer({})
  const { state, cookiesToSet } = await checkSession(current(), TIME_LIMIT_MS)
  assert.equal(state.status, "authenticated")
  assert.equal(state.user.id, USER.id)
  assert.deepEqual(cookiesToSet, [])
})

test("refreshes an expired token and returns the new cookie", async () => {
  authServer({})
  const { state, cookiesToSet } = await checkSession(expired(), TIME_LIMIT_MS)
  assert.equal(state.status, "authenticated")
  assert.ok(cookiesToSet.some(({ name, value }) => name === COOKIE && value))
})

test("is unauthenticated, without a request, when there is no session", async () => {
  authServer({})
  const { state, cookiesToSet } = await checkSession([{ name: "theme", value: "dark" }], TIME_LIMIT_MS)
  assert.deepEqual(state, { status: "unauthenticated" })
  assert.deepEqual(cookiesToSet, [])
  assert.deepEqual(requests, [])
})

test("deletes only the session cookies when the session is refused", async () => {
  for (const [requestCookies, server] of [
    [current(), { user: error(401) }],
    [current(), { user: error(403) }],
    [expired(), { token: error(400) }],
  ]) {
    authServer(server)
    const { state, cookiesToSet } = await checkSession(requestCookies, TIME_LIMIT_MS)
    assert.deepEqual(state, { status: "unauthenticated" })
    assert.deepEqual(cookiesToSet, [{ name: COOKIE, value: "", options: { path: "/", maxAge: 0 } }])
  }
})

test("keeps the session when a refresh is rate limited or fails", async () => {
  for (const status of [429, 500]) {
    authServer({ token: error(status) })
    const { state, cookiesToSet } = await checkSession(expired(), TIME_LIMIT_MS)
    assert.deepEqual(state, { status: "unavailable" }, String(status))
    assert.deepEqual(cookiesToSet, [], String(status))
  }
})

test("returns refreshed tokens even if the user check then fails or hangs", async () => {
  for (const user of [error(503), hang]) {
    authServer({ user })
    const { state, cookiesToSet } = await checkSession(expired(), TIME_LIMIT_MS)
    assert.deepEqual(state, { status: "unavailable" })
    assert.ok(cookiesToSet.some(({ name, value }) => name === COOKIE && value))
  }
})

test("gives up at the time limit and refuses access", async () => {
  for (const [requestCookies, server] of [
    [current(), { user: hang }],
    [expired(), { token: hang }],
    [expired(), { token: error(503) }],
  ]) {
    authServer(server)
    const { state, cookiesToSet, elapsed } = await timedCheck(requestCookies)
    assert.deepEqual(state, { status: "unavailable" })
    assert.deepEqual(cookiesToSet, [])
    assert.ok(elapsed < TIME_LIMIT_MS + 1000, `${elapsed}ms`)
  }
})

test("sends no further refresh requests after the time limit", async () => {
  authServer({ token: error(503) })
  await checkSession(expired(), TIME_LIMIT_MS)
  const sent = requests.length
  assert.ok(sent > 0)

  // Longer than the next retry delay of supabase-js
  await new Promise((resolve) => setTimeout(resolve, 1500))
  assert.equal(requests.length, sent)
})
