import { type NextRequest, NextResponse } from "next/server"
import { checkSession } from "@/lib/supabase/session"

const PROTECTED_PATHS = ["/eq", "/chat"]

export async function middleware(request: NextRequest) {
  const { state, cookiesToSet } = await checkSession(request.cookies.getAll())

  // Pass cookie changes on to the page as well as back to the browser.
  cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
  const response = respond(request, state.status)
  cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options))
  return response
}

function respond(request: NextRequest, status: "authenticated" | "unauthenticated" | "unavailable"): NextResponse {
  const { pathname } = request.nextUrl
  const isProtected = PROTECTED_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`))
  // Server actions check the user themselves. Redirecting their requests would stop
  // them from telling the page that the session has ended.
  const isServerAction = request.method === "POST" && request.headers.has("next-action")

  if (status === "authenticated" || !isProtected || isServerAction) return NextResponse.next({ request })
  if (status === "unavailable") {
    return NextResponse.rewrite(new URL("/auth-unavailable", request.url), { status: 503 })
  }
  return NextResponse.redirect(new URL("/", request.url))
}

// API routes are left out: they check the user themselves and answer with a JSON
// status code, where the middleware would redirect to an HTML page.
export const config = {
  matcher: ["/", "/eq/:path*", "/chat/:path*"],
}
