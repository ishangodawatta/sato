"use client"

import type React from "react"
import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SatoLogo } from "@/components/sato-logo"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { ThemeToggleButton } from "@/components/theme-toggle"
import { useAuth } from "@/context/auth-provider"

export default function LoginPage() {
  const router = useRouter()
  const { isAuthenticated, isLoading, signIn } = useAuth()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [sessionEnded, setSessionEnded] = useState(false)

  useEffect(() => {
    setSessionEnded(new URLSearchParams(window.location.search).get("reason") === "session-ended")
  }, [])

  // Redirect if already authenticated
  useEffect(() => {
    if (isAuthenticated && !isLoading) {
      router.push("/eq")
    }
  }, [isAuthenticated, isLoading, router])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setIsSubmitting(true)

    try {
      const { error } = await signIn(email, password)
      if (error) {
        setError(error.message || "Failed to sign in")
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  // Show loading state while checking auth
  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="animate-pulse text-center">
          <SatoLogo />
          <p className="mt-4 text-muted-foreground">Loading...</p>
        </div>
      </div>
    )
  }

  // Usually visible only for a moment. The plain link reloads the page, which
  // recovers if the redirect does not complete.
  if (isAuthenticated) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center space-y-4 text-center">
        <SatoLogo />
        <p className="text-muted-foreground">You are signed in. Opening the app...</p>
        <a href="/eq" className="text-sm underline">
          Continue if nothing happens
        </a>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center p-4 md:p-24">
      <div className="absolute top-4 right-4">
        <ThemeToggleButton />
      </div>
      <Card className="w-full max-w-md">
        <CardHeader className="bg-gradient-to-r from-neutral-800 to-neutral-900 text-white rounded-t-lg">
          <div className="flex flex-col items-center justify-center">
            <div className="text-white scale-150 transform my-4">
              <SatoLogo />
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-6 pb-6">
          {sessionEnded && !error && (
            <Alert className="mb-4">
              <AlertDescription>Your session has ended. Please sign in again.</AlertDescription>
            </Alert>
          )}
          {error && (
            <Alert variant="destructive" className="mb-4">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                placeholder="Enter your email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            <Button type="submit" className="w-full mb-4" disabled={isSubmitting}>
              {isSubmitting ? "Signing in..." : "Continue"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
