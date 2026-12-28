import { cache } from "react"
import { cookies } from "next/headers"
import { type AuthState, checkSession } from "@/lib/supabase/session"

/**
 * Checks who is making the request. Allow access only when the status is "authenticated".
 *
 * cache() shares the result within a single server render.
 */
export const getAuthState = cache(async (): Promise<AuthState> => {
  const cookieStore = await cookies()
  const { state, cookiesToSet } = await checkSession(cookieStore.getAll())

  try {
    cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options))
  } catch {
    // Server Components cannot write cookies. The middleware has already
    // refreshed the session for page requests, so this is safe to ignore.
  }

  return state
})
