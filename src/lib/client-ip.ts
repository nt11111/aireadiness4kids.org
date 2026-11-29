/**
 * The visitor's IP, for per-IP rate limits (rate-limit.ts HMACs it before storing, so it's never
 * kept). Server only. Works with an API route's context or a page's Astro global.
 */
import { usingEmulators } from "./firebase-admin";

export function clientIp(context: { request: Request; readonly clientAddress: string }) {
  // Test runs only (the emulators): each test can send its own "IP", so parallel tests don't share a limit.
  if (usingEmulators()) return context.request.headers.get("x-ark-test-ip") ?? "127.0.0.1";
  try {
    return context.clientAddress;
  } catch {
    return "unknown";
  }
}
