import { HttpError } from "@/lib/hub/security";

/** The AI provider could not answer (missing key, limit reached, outage). Callers fall back to the built-in bot. */
export class AiUnavailable extends HttpError {}
