import { AuthUnavailable } from "@/components/auth-unavailable"

// The middleware serves this at the address of the protected page, so that
// reloading retries that page. It is outside the (main) group because AuthProvider
// would try to refresh the session, and supabase-js deletes it if that fails.
export default function AuthUnavailablePage() {
  return <AuthUnavailable />
}
