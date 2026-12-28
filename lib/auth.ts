import { cache } from "react"
import type { User } from "@supabase/supabase-js"
import { isAuthUnavailable } from "@/lib/auth-error"
import { createClient } from "@/lib/supabase/server"

export type AuthState =
  | { status: "authenticated"; user: User }
  | { status: "unauthenticated" }
  // The Auth server could not answer. Refuse access, but do not treat the user as signed out.
  | { status: "unavailable" }

/**
 * Checks who is making the request. Allow access only when the status is "authenticated".
 *
 * Uses getUser, which checks the token with the Supabase Auth server. getSession
 * only decodes the cookie, which a client can forge.
 *
 * cache() shares the result within a single server render.
 */
export const getAuthState = cache(async (): Promise<AuthState> => {
  const supabase = await createClient()
  const { data, error } = await supabase.auth.getUser()

  if (!error && data.user) return { status: "authenticated", user: data.user }
  return { status: isAuthUnavailable(error) ? "unavailable" : "unauthenticated" }
})
