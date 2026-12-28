import { cache } from "react"
import type { User } from "@supabase/supabase-js"
import { createClient } from "@/lib/supabase/server"

/**
 * Returns the signed-in user, or null.
 *
 * Uses getUser, which checks the token with the Supabase Auth server. getSession
 * only decodes the cookie, which a client can forge. Any error, including the
 * Auth server being unreachable, counts as signed out.
 *
 * cache() shares the result within a single server render.
 */
export const getAuthenticatedUser = cache(async (): Promise<User | null> => {
  const supabase = await createClient()
  const { data, error } = await supabase.auth.getUser()
  return error ? null : data.user
})
