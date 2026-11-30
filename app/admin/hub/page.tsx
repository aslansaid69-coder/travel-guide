import { staffSession } from "@/lib/hub/access";
import { redirect } from "next/navigation";
import { HubAdmin } from "@/components/hub/admin";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Travel desk",
  robots: { index: false, follow: false },
};
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ request?: string }>;
}) {
  const requested = (await searchParams).request;
  const initialRequestId =
    requested && /^[a-zA-Z0-9_-]{1,120}$/.test(requested) ? requested : null;
  if (!(await staffSession())) redirect("/auth/sign-in");
  return (
    <>
      <div className="hub-page hub-admin">
        <HubAdmin initialRequestId={initialRequestId} />
      </div>
    </>
  );
}
