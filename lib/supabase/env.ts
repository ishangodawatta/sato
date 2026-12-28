/**
 * Reads the public Supabase settings, throwing if either is missing.
 *
 * The variables must be referenced by their full literal names: Next.js inlines
 * NEXT_PUBLIC_ values into the browser bundle by text substitution.
 */
export function getSupabaseEnv(): { url: string; anonKey: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()

  if (!url || !anonKey) {
    const missing = [
      !url && "NEXT_PUBLIC_SUPABASE_URL",
      !anonKey && "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    ].filter(Boolean)
    throw new Error(`Missing required environment variable(s): ${missing.join(", ")}. See .env.example.`)
  }

  return { url, anonKey }
}
