import { type CookieOptions, createServerClient } from "@supabase/ssr"
import type { User } from "@supabase/supabase-js"
import { isAuthUnavailable } from "../auth-error.ts"
import { getSupabaseEnv } from "./env.ts"

export const AUTH_TIME_LIMIT_MS = 5000

const AUTH_COOKIE = /^sb-.+-auth-token(\.\d+)?$/

export type AuthState =
  | { status: "authenticated"; user: User }
  | { status: "unauthenticated" }
  // The Auth server could not answer. Refuse access, but do not treat the user as signed out.
  | { status: "unavailable" }

interface Cookie {
  name: string
  value: string
}

type CookieToSet = Cookie & { options: CookieOptions }

interface SessionCheck {
  state: AuthState
  /** Changes that the caller must send to the browser, if it can. */
  cookiesToSet: CookieToSet[]
}

/**
 * Checks the session in a request's cookies, refreshing it if it has expired.
 *
 * Uses getUser, which checks the token with the Supabase Auth server. getSession
 * only decodes the cookie, which a client can forge.
 */
export async function checkSession(requestCookies: Cookie[], timeLimitMs = AUTH_TIME_LIMIT_MS): Promise<SessionCheck> {
  const { url, anonKey } = getSupabaseEnv()
  const current = new Map(requestCookies.map(({ name, value }) => [name, value]))
  const changes = new Map<string, CookieToSet>()

  const deadline = new AbortController()
  const timedOut = new Promise<null>((resolve) => {
    deadline.signal.addEventListener("abort", () => resolve(null))
  })
  const timer = setTimeout(() => deadline.abort(), timeLimitMs)

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll: () => Array.from(current, ([name, value]) => ({ name, value })),
      setAll: (cookiesToSet) =>
        cookiesToSet.forEach((cookie) => {
          current.set(cookie.name, cookie.value)
          changes.set(cookie.name, cookie)
        }),
    },
    global: {
      // supabase-js retries a failed refresh for up to 30 seconds. Once time is up, a
      // plain 500 makes it stop, so that it cannot use the refresh token unseen.
      fetch: async (input, init) =>
        deadline.signal.aborted
          ? new Response(JSON.stringify({ message: "Time limit reached" }), { status: 500 })
          : fetch(input, { ...init, signal: deadline.signal }),
    },
  })

  try {
    const result = await Promise.race([supabase.auth.getUser(), timedOut])
    const cookiesToSet = [...changes.values()]

    if (result?.data.user) return { state: { status: "authenticated", user: result.data.user }, cookiesToSet }

    if (!result || isAuthUnavailable(result.error)) {
      // supabase-js deletes the session when a refresh gets a 429 or 500. Ignore that,
      // but keep any tokens that were refreshed before the failure.
      const wasRefreshed = cookiesToSet.some(({ value }) => value)
      return { state: { status: "unavailable" }, cookiesToSet: wasRefreshed ? cookiesToSet : [] }
    }

    // Drop a refused session. Otherwise the login page would still see the cookie,
    // treat the user as signed in and never show the form.
    const deletions = requestCookies
      .filter(({ name }) => AUTH_COOKIE.test(name))
      .map(({ name }) => ({ name, value: "", options: { path: "/", maxAge: 0 } }))
    return { state: { status: "unauthenticated" }, cookiesToSet: deletions }
  } finally {
    clearTimeout(timer)
  }
}
