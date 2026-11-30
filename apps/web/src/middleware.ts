import { NextResponse, type NextRequest } from "next/server";

/**
 * Edge pre-check only: bounce requests without a session cookie away from app routes.
 * The real session validation and tenant authorization happen server-side on every request
 * (src/server/auth/current.ts, src/server/tenancy/access.ts).
 */
export function middleware(request: NextRequest) {
  if (!request.cookies.has("atlas_session")) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("next", request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/app/:path*", "/w/:path*"] };
