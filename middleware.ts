import { type NextRequest, NextResponse } from "next/server"
import { createServerClient } from "@supabase/ssr"
import { getSupabaseEnv } from "@/lib/supabase/env"

const PROTECTED_PATHS = ["/eq", "/chat"]
const AUTH_COOKIE = /^sb-.+-auth-token(\.\d+)?$/

export async function middleware(request: NextRequest) {
  const { url, anonKey } = getSupabaseEnv()
  let response = NextResponse.next({ request })

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookiesToSet) => {
        // Pass refreshed cookies on to the page as well as back to the browser.
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
        response = NextResponse.next({ request })
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options))
      },
    },
  })

  // Validates the token with the Auth server and refreshes it if it has expired.
  const { data, error } = await supabase.auth.getUser()
  if (data.user) return response

  const { pathname } = request.nextUrl
  const isProtected = PROTECTED_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`))

  if (isProtected) {
    const redirect = NextResponse.redirect(new URL("/", request.url))
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie))
    response = redirect
  }

  // Drop a session the Auth server has refused. Otherwise the login page would
  // still see the cookie, treat the user as signed in and never show the form.
  if (error?.status === 401 || error?.status === 403) {
    request.cookies
      .getAll()
      .filter(({ name }) => AUTH_COOKIE.test(name))
      .forEach(({ name }) => response.cookies.set(name, "", { path: "/", maxAge: 0 }))
  }

  return response
}

// API routes check the user themselves. Leaving them out avoids passing large
// audio uploads through the middleware, where newer Next.js versions limit the body size.
export const config = {
  matcher: ["/", "/eq/:path*", "/chat/:path*"],
}
