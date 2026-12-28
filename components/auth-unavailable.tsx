"use client"

import { Button } from "@/components/ui/button"
import { SatoLogo } from "@/components/sato-logo"

/** Shown in place of a protected page while the Auth server cannot confirm the session. */
export function AuthUnavailable() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center space-y-4 p-4 text-center">
      <SatoLogo />
      <h1 className="text-xl font-medium">We could not check your sign-in</h1>
      <p role="alert" className="max-w-md text-muted-foreground">
        The sign-in service is temporarily unavailable. You have not been signed out. Please wait a moment and try again.
      </p>
      <Button onClick={() => window.location.reload()}>Try again</Button>
    </div>
  )
}
