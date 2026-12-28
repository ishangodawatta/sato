import type React from "react"
import { redirect } from "next/navigation"
import ProtectedRoute from "@/app/protected-route"
import { getAuthenticatedUser } from "@/lib/auth"

export default async function ChatLayout({ children }: { children: React.ReactNode }) {
  // Repeats the middleware check so that protection does not rest on it alone.
  if (!(await getAuthenticatedUser())) redirect("/")

  return <ProtectedRoute>{children}</ProtectedRoute>
}
