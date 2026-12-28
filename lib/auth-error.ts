/** The parts of a Supabase AuthError that show whether the request can be retried. */
interface AuthErrorLike {
  name?: string
  status?: number
}

/**
 * Whether the Auth server could not answer, as opposed to refusing the session.
 *
 * Covers network failures, rate limiting and server errors. AuthUnknownError means
 * that the response was not JSON, such as an error page from a proxy.
 */
export function isAuthUnavailable(error: AuthErrorLike | null | undefined): boolean {
  if (!error) return false
  if (error.name === "AuthRetryableFetchError" || error.name === "AuthUnknownError") return true
  return error.status !== undefined && (error.status === 429 || error.status >= 500)
}
