import { AuthUnavailable } from "@/components/auth-unavailable"

// The middleware serves this at the address of the protected page, so that
// reloading retries that page.
export default function AuthUnavailablePage() {
  return <AuthUnavailable />
}
