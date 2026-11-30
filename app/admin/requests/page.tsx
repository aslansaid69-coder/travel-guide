import Link from "next/link";
import { requirePage } from "@/lib/auth/session";
import { ownerInbox } from "@/lib/admin/inbox";
import { listParams, type SearchParams } from "@/lib/admin/list";
import {
  Badge,
  Empty,
  formatDate,
  formatMoney,
  PageHeader,
  Pagination,
} from "@/components/admin/ui";
import { AutoRefresh } from "@/components/tours/auto-refresh";
export const metadata = { title: "Client inbox" };
export default async function Inbox({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const actor = await requirePage("bookings.manage", "/admin/requests");
  const p = listParams(await searchParams),
    filter = ["reply", "active"].includes(p.status) ? p.status : "all";
  const rows = await ownerInbox(actor, p.q, filter, p.page);
  return (
    <>
      <PageHeader
        title="Client inbox"
        intro="Every itinerary request and guided booking in one place. Open a conversation, agree the final quote and arrange payment with your traveller."
      >
        <Link
          href="/admin/payments/offline"
          className="admin-button admin-button-primary"
        >
          Payment instructions
        </Link>
      </PageHeader>
      <AutoRefresh seconds={30} times={120} />
      <p className="admin-muted">
        Refreshes every 30 seconds for one hour while this tab is visible.
        “Needs reply” means the latest visible message is from the traveller.
      </p>
      <form className="admin-filters" method="get">
        <label>
          Search clients
          <input
            name="q"
            defaultValue={p.q}
            maxLength={120}
            placeholder="Name, email or request ID"
          />
        </label>
        <label>
          Show
          <select name="status" defaultValue={filter}>
            <option value="all">All requests</option>
            <option value="reply">Needs reply</option>
            <option value="active">Active trips</option>
          </select>
        </label>
        <button className="admin-button">Apply</button>
      </form>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Traveller</th>
              <th>Trip</th>
              <th>Conversation</th>
              <th>Payment</th>
              <th>Open</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={String(r.id)}>
                <td>
                  <strong>{String(r.name || "Traveller")}</strong>
                  <small>{String(r.email || "")}</small>
                </td>
                <td>
                  {String(r.date)}
                  <small>
                    {String(r.kind)} · {String(r.status)}
                  </small>
                </td>
                <td>
                  {r.needs_reply && <Badge tone="warn">Needs reply</Badge>}
                  <p>
                    {String(
                      r.last_message || "New request — introduce yourself.",
                    ).slice(0, 150)}
                  </p>
                  <small>{formatDate(r.updated_at as string)}</small>
                </td>
                <td>
                  {String(r.payment)}
                  <small>
                    Recorded:{" "}
                    {formatMoney(Number(r.paid_minor), String(r.currency))}
                  </small>
                </td>
                <td>
                  <Link
                    className="admin-button"
                    href={
                      r.kind === "tour"
                        ? `/admin/bookings/${r.id}#conversation`
                        : `/admin/hub?request=${encodeURIComponent(String(r.id))}#request`
                    }
                  >
                    Open conversation
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && (
        <Empty>
          No matching requests. New clients appear here after sending a trip
          request.
        </Empty>
      )}
      <Pagination
        base="/admin/requests"
        params={p}
        total={Number(rows[0]?.total || 0)}
      />
    </>
  );
}
