import { NextResponse } from "next/server";
import { requestOrigin } from "@/mcp/origin";

// Middleware requires absolute redirect URLs. Use the incoming host so local
// aliases retain their own cookies, OAuth verifier, and browser draft storage.
export function redirectResponse(request: Request, location: string, status = 307) {
  return NextResponse.redirect(new URL(location, requestOrigin(request)), status);
}
