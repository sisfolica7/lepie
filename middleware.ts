import { NextResponse, type NextRequest } from "next/server";

// Cheap check only: pages verify the signed cookie themselves via requireUser().
export function middleware(req: NextRequest) {
  if (!req.cookies.has("lepie_session")) {
    return NextResponse.redirect(new URL("/login", req.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!login|health|_next|favicon.ico).*)"],
};
