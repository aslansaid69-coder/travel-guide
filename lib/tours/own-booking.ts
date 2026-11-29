import "server-only";
import { notFound, redirect } from "next/navigation";
import { currentUser } from "@/lib/auth/session";
import { getBooking } from "@/lib/tours/service";

/** Loads a booking for its owner (or OWNER/ADMIN); redirects to sign-in, 404 for anyone else. */
export async function ownBooking(id: string, path: string) {
  const user = await currentUser();
  if (!user) redirect(`/auth/sign-in?next=${encodeURIComponent(path)}`);
  const b = /^tb_[a-z0-9]{8,40}$/.test(id) ? await getBooking(id) : null;
  if (!b || (b.user_id !== user.id && user.role !== "owner" && user.role !== "admin")) notFound();
  return b;
}
