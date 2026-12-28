"use client"

import type React from "react"
import { createContext, useContext, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { removeLegacySessions } from "@/lib/legacy-session"
import { createClient } from "@/lib/supabase/client"

type AuthContextType = {
  isAuthenticated: boolean
  isLoading: boolean
  signIn: (email: string, password: string) => Promise<{ error: any }>
  signOut: () => Promise<{ error: Error | null }>
  /** Call when the server reports that the session is no longer valid. */
  endSession: () => void
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false)
  const [isLoading, setIsLoading] = useState<boolean>(true)
  const router = useRouter()

  // Lazy initialiser: one client for the lifetime of the provider, not one per render.
  const [supabase] = useState(createClient)

  useEffect(() => {
    // Check initial session
    const checkSession = async () => {
      try {
        const { data } = await supabase.auth.getSession()
        setIsAuthenticated(!!data.session)
      } catch (error) {
        console.error("Error checking session:", error)
      } finally {
        setIsLoading(false)
      }
    }

    checkSession()

    // Set up auth state listener
    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      setIsAuthenticated(!!session)
      setIsLoading(false)
    })

    return () => {
      authListener?.subscription.unsubscribe()
    }
  }, [supabase.auth])

  useEffect(() => {
    try {
      removeLegacySessions(window.localStorage)
    } catch {
      // Reading localStorage throws when the browser blocks storage
    }
  }, [])

  const signIn = async (email: string, password: string) => {
    setIsLoading(true)
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      })

      if (!error) {
        router.push("/eq")
        router.refresh()
      }

      return { error }
    } finally {
      setIsLoading(false)
    }
  }

  // Does not set isLoading: that would unmount the page that has to show a failure.
  const signOut = async (): Promise<{ error: Error | null }> => {
    try {
      // On failure supabase-js keeps the session, whatever the scope, so there is no
      // local sign-out to fall back on.
      const { error } = await supabase.auth.signOut()
      if (error) return { error }
    } catch (error) {
      return { error: error instanceof Error ? error : new Error("Sign-out failed") }
    }

    router.push("/")
    router.refresh()
    return { error: null }
  }

  // A full page load, because this provider still believes the user is signed in.
  // The middleware removes any refused session cookie on the way.
  const endSession = () => window.location.assign("/?reason=session-ended")

  return (
    <AuthContext.Provider value={{ isAuthenticated, isLoading, signIn, signOut, endSession }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider")
  }
  return context
}
