import { z } from "zod";
import { currentUser } from "@/lib/auth/session";
import { body, HttpError, limit, origin } from "@/lib/hub/security";
import {
  bookingMessages,
  conversationAccess,
  sendBookingMessage,
} from "@/lib/tours/conversation";
export const dynamic = "force-dynamic";
async function route(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const id = z
      .string()
      .regex(/^tb_[a-z0-9]{8,40}$/)
      .parse((await context.params).id);
    const user = await currentUser();
    await conversationAccess(id, user);
    if (request.method === "POST") {
      origin(request);
      await limit(request, `booking-chat:${user!.id}`, 60);
      await sendBookingMessage(id, user, await body(request));
    }
    return Response.json(
      { messages: await bookingMessages(id) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return Response.json(
      {
        error:
          e instanceof HttpError
            ? e.message
            : e instanceof z.ZodError
              ? "Write a message of 1–4000 characters."
              : "Messages are temporarily unavailable. Please retry.",
      },
      {
        status:
          e instanceof HttpError
            ? e.status
            : e instanceof z.ZodError
              ? 400
              : 503,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }
}
export const GET = route;
export const POST = route;
