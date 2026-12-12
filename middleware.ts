import { clerkMiddleware } from "@clerk/nextjs/server";

export default clerkMiddleware();

export const config = {
  // Clerk only needs to see the bridge that calls `auth()`. Everything else
  // is authenticated by the skilmatch_session cookie (lib/recruiter-session),
  // and pages stay client-gated exactly as before.
  matcher: ["/api/auth/:path*", "/__clerk/:path*"],
};
