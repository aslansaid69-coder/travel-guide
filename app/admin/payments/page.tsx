import Link from "next/link";
import { requirePage } from "@/lib/auth/session";
import { database } from "@/lib/db";
import {
  likePattern,
  listParams,
  sortKey,
  offset,
  PAGE_SIZE,
  type SearchParams,
} from "@/lib/admin/list";
import { paymentProvider } from "@/lib/payments";
import {
  Badge,
  Empty,
  Filters,
  formatDate,
  formatMoney,
  PageHeader,
  Pagination,
} from "@/components/admin/ui";

export const metadata = { title: "Payments" };
const STATUSES = [
  "created",
  "paid",
  "failed",
  "expired",
  "refunded",
  "partially_refunded",
] as const;

const PAYMENT_SORTS = { new: "newest first", old: "oldest first", amount: "largest amount" };

export default async function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const user = await requirePage("payments.view", "/admin/payments");
  const p = listParams(await searchParams);
  const status = (STATUSES as readonly string[]).includes(p.status)
    ? p.status
    : "";
  const sql = database();
  const like = likePattern(p.q);
  const sort = sortKey(p, PAYMENT_SORTS);
  const order = sort === "old" ? sql`t.created_at` : sort === "amount" ? sql`t.amount_minor DESC` : sql`t.created_at DESC`;
  const where = sql`(${p.q} = '' OR t.id ILIKE ${like} OR t.booking_id ILIKE ${like} OR t.provider_payment_id ILIKE ${like} OR b.email ILIKE ${like}) AND (${status} = '' OR t.status = ${status})`;
  const [rows, count, totals, events] = await Promise.all([
    sql`SELECT t.*,b.email FROM tour_payments t JOIN tour_bookings b ON b.id=t.booking_id WHERE ${where} ORDER BY ${order} LIMIT ${PAGE_SIZE} OFFSET ${offset(p)}`,
    sql`SELECT count(*)::int AS n FROM tour_payments t JOIN tour_bookings b ON b.id=t.booking_id WHERE ${where}`,
    sql`SELECT currency, sum(amount_minor - refunded_minor) FILTER (WHERE status IN ('paid','partially_refunded'))::bigint AS net, count(*) FILTER (WHERE status='paid')::int AS paid FROM tour_payments WHERE created_at > now() - interval '30 days' GROUP BY currency`,
    sql`SELECT provider,event_id,type,booking_id,outcome,amount_minor,currency,received_at FROM payment_events ORDER BY received_at DESC LIMIT 30`,
  ]);
  const provider = paymentProvider();
  return (
    <>
      <PageHeader
        title="Payments"
        intro="Card payments for self-service tours. Refunds are issued from a booking."
      >
        {user.role === "owner" && (
          <Link className="admin-button" href="/admin/payments/desk">
            Travel-desk payments, codes & payouts →
          </Link>
        )}
      </PageHeader>
      <section className="admin-card">
        <h2>Use the free manager-assisted workflow</h2>
        <p>
          Discuss the final quote in the client inbox, confirm pay on arrival
          and record verified cash or bank transfers. No card gateway is
          required.
        </p>
        <Link
          className="admin-button admin-button-primary"
          href="/admin/payments/offline"
        >
          Payment instructions and offline receipts
        </Link>
      </section>
      <div className="admin-grid">
        <div className="admin-card admin-stat">
          <span>Provider</span>
          <strong>{provider.label}</strong>
          <Badge
            tone={
              provider.configured()
                ? provider.testMode()
                  ? "warn"
                  : "ok"
                : "bad"
            }
          >
            {provider.configured()
              ? provider.testMode()
                ? "Test mode"
                : "Live"
              : "Not configured"}
          </Badge>
        </div>
        {totals.map((t) => (
          <div className="admin-card admin-stat" key={String(t.currency)}>
            <span>Net received · 30 days · {String(t.currency)}</span>
            <strong>
              {formatMoney(Number(t.net || 0), String(t.currency))}
            </strong>
            <span>{Number(t.paid)} payments</span>
          </div>
        ))}
      </div>
      <Filters
        params={p}
        statuses={STATUSES}
        placeholder="Search payment, booking or email"
        sorts={PAYMENT_SORTS}
      />
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Payment</th>
              <th>Booking</th>
              <th>Amount</th>
              <th>Status</th>
              <th>Created</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={String(r.id)}>
                <td>
                  {String(r.id)}
                  <small>
                    {String(r.provider)} {r.livemode ? "· LIVE" : "· test"} ·{" "}
                    {String(
                      r.provider_payment_id || r.provider_session_id || "",
                    )}
                  </small>
                </td>
                <td>
                  <Link href={`/admin/bookings/${String(r.booking_id)}`}>
                    {String(r.booking_id)}
                  </Link>
                  <small>{String(r.email)}</small>
                </td>
                <td>
                  {formatMoney(Number(r.amount_minor), String(r.currency))}
                  {Number(r.refunded_minor) > 0 && (
                    <small>
                      refunded{" "}
                      {formatMoney(
                        Number(r.refunded_minor),
                        String(r.currency),
                      )}
                    </small>
                  )}
                </td>
                <td>
                  <Badge
                    tone={
                      r.status === "paid"
                        ? "ok"
                        : r.status === "created"
                          ? "warn"
                          : "bad"
                    }
                  >
                    {String(r.status)}
                  </Badge>
                </td>
                <td>{formatDate(r.created_at as string)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && <Empty>No payments yet.</Empty>}
      <Pagination
        base="/admin/payments"
        params={p}
        total={Number(count[0]?.n || 0)}
      />
      <section className="admin-card" id="webhooks">
        <h2>Webhook log (last 30)</h2>
        <p className="admin-muted">
          Every verified message from Stripe or PayPal, processed once. A repeated message is recognised by its event id and ignored.
          “mismatch” or “paid-after-cancel” needs your attention on the booking page.
        </p>
        {events.length ? (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Received</th>
                  <th>Provider</th>
                  <th>Event</th>
                  <th>Booking</th>
                  <th>Amount</th>
                  <th>Result</th>
                </tr>
              </thead>
              <tbody>
                {events.map((e) => (
                  <tr key={`${String(e.provider)}:${String(e.event_id)}`}>
                    <td>{formatDate(e.received_at as string)}</td>
                    <td>{String(e.provider)}</td>
                    <td>
                      {String(e.type)}
                      <small>{String(e.event_id).slice(0, 40)}</small>
                    </td>
                    <td>{e.booking_id ? <Link href={`/admin/bookings/${String(e.booking_id)}`}>{String(e.booking_id)}</Link> : "—"}</td>
                    <td>{e.amount_minor != null ? formatMoney(Number(e.amount_minor), String(e.currency || "KZT")) : "—"}</td>
                    <td>
                      <Badge tone={["paid", "refunded", "already-paid"].includes(String(e.outcome)) ? "ok" : ["mismatch", "paid-after-cancel", "unknown-session"].includes(String(e.outcome)) ? "bad" : "warn"}>
                        {String(e.outcome ?? "—")}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>No webhook messages yet.</Empty>
        )}
      </section>
    </>
  );
}
