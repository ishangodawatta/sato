import type React from "react"
import { redirect } from "next/navigation"
import ProtectedRoute from "@/app/(main)/protected-route"
import { AuthUnavailable } from "@/components/auth-unavailable"
import { getAuthState } from "@/lib/auth"

export default async function EQLayout({ children }: { children: React.ReactNode }) {
  // Repeats the middleware check so that protection does not rest on it alone.
  const { status } = await getAuthState()
  if (status === "unavailable") return <AuthUnavailable />
  if (status !== "authenticated") redirect("/")

  return <ProtectedRoute>{children}</ProtectedRoute>
}
