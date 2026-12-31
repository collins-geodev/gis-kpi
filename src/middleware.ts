import {
  convexAuthNextjsMiddleware,
  createRouteMatcher,
  nextjsMiddlewareRedirect,
} from "@convex-dev/auth/nextjs/server";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import {
  FRAMED,
  keepSignedInFrame,
  keepsPartitions,
  openedByPoloSphere,
} from "@/lib/framed-cookies";

const isSignInPage = createRouteMatcher(["/signin"]);
const isPublicRoute = createRouteMatcher(["/signin"]);

const withAuth = convexAuthNextjsMiddleware(async (request, { convexAuth }) => {
  const authenticated = await convexAuth.isAuthenticated();
  if (isSignInPage(request) && authenticated) {
    return nextjsMiddlewareRedirect(request, "/overview");
  }
  if (!isPublicRoute(request) && !authenticated) {
    return nextjsMiddlewareRedirect(request, "/signin");
  }
});

export default async function middleware(request: NextRequest, event: NextFetchEvent) {
  const response = (await withAuth(request, event)) ?? NextResponse.next();
  if (keepsPartitions(request.headers)) {
    const marked = request.cookies.has(FRAMED);
    keepSignedInFrame(response.headers, marked, openedByPoloSphere(request.headers));
  }
  return response;
}

export const config = {
  // Run on everything except Next internals and static files.
  matcher: ["/((?!.*\\..*|_next).*)", "/", "/(api|trpc)(.*)"],
};
