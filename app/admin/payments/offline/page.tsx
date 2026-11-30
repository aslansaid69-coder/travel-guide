import Link from "next/link";
import { randomUUID } from "node:crypto";
import { requirePage } from "@/lib/auth/session";
import { database } from "@/lib/db";
import { paymentInstructions } from "@/lib/admin/offline-payments";
import {
  Notice,
  PageHeader,
  formatMoney,
  formatDate,
} from "@/components/admin/ui";
import { SubmitButton } from "@/components/admin/confirm";
import { saveInstructions, recordReceipt } from "./actions";
export const metadata = { title: "Free payment workflow" };
export default async function OfflinePayments({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  const actor = await requirePage("payments.view", "/admin/payments/offline"),
    sp = await searchParams,
    sql = database();
  const [text, requests, receipts] = await Promise.all([
    paymentInstructions(),
    sql`SELECT r.id,r.guest->>'name' AS name,r.currency,r.paid_minor,q.amount_minor FROM hub_requests r JOIN hub_quotes q ON q.id=r.quote_id WHERE r.status IN ('confirmed','completed') AND q.status='approved' ORDER BY r.updated_at DESC LIMIT 100`,
    sql`SELECT c.id,c.request_id,c.amount_minor,c.currency,c.created_at,r.guest->>'name' AS name,d.method,d.reference FROM platform_cash c JOIN hub_requests r ON r.id=c.request_id LEFT JOIN offline_payment_details d ON d.receipt_id=c.id ORDER BY c.created_at DESC LIMIT 30`,
  ]);
  return (
    <>
      <PageHeader
        title="Arrange payment with your client"
        intro="No payment API or subscription is needed. Agree the quote in the private conversation, confirm pay on arrival, then record only money you have actually received."
      >
        <Link className="admin-button" href="/admin/requests">
          Client inbox
        </Link>
      </PageHeader>
      <Notice message={sp.notice} tone="ok" />
      <Notice message={sp.error} tone="bad" />
      <section className="admin-card">
        <h2>A clear payment process</h2>
        <ol>
          <li>
            Open the client conversation and send the final quote from the
            travel desk.
          </li>
          <li>
            The client approves it and selects “Pay on arrival” to confirm the
            package and check capacity.
          </li>
          <li>
            Agree cash or your own bank-transfer method in that private thread.
            Verify any transfer directly with your bank.
          </li>
          <li>
            Record the receipt below. A client message or screenshot never marks
            a booking as paid automatically.
          </li>
        </ol>
        <p className="admin-muted">
          This website does not process or move money. Your bank may charge
          fees. Do not ask for card numbers, CVV codes or passwords in chat.
          Card testing remains separate.
        </p>
        <Link href="/admin/payments/desk">
          Advanced quotes, receipt documents and offline refunds
        </Link>
      </section>
      {actor.role === "owner" && (
        <div className="admin-two">
          <section className="admin-card">
            <h2>Your private payment instructions</h2>
            <p>
              Write the methods and recipient details you want clients to use.
              These appear only to the client with the private request link
              after their quote is approved. Leave blank to agree each payment
              in chat.
            </p>
            <form action={saveInstructions} className="admin-form">
              <label>
                Instructions
                <textarea
                  name="text"
                  rows={7}
                  maxLength={2000}
                  defaultValue={text}
                />
              </label>
              <SubmitButton>Save instructions</SubmitButton>
            </form>
          </section>
          <section className="admin-card">
            <h2>Record a verified receipt</h2>
            <form action={recordReceipt} className="admin-form">
              <input type="hidden" name="id" value={randomUUID()} />
              <label>
                Confirmed itinerary package
                <select name="requestId" required defaultValue="">
                  <option value="" disabled>
                    Choose a client
                  </option>
                  {requests.map((r) => (
                    <option value={String(r.id)} key={String(r.id)}>
                      {String(r.name)} · {String(r.currency)} ·{" "}
                      {String(r.id).slice(0, 8)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Amount received (booking currency)
                <input
                  name="amount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  max={1000000}
                  required
                />
              </label>
              <label>
                Method
                <select name="method">
                  <option value="cash">Cash</option>
                  <option value="bank-transfer">
                    Bank transfer you have verified
                  </option>
                </select>
              </label>
              <label>
                Bank reference or cash receipt note
                <input name="reference" maxLength={300} required />
              </label>
              <label className="admin-check">
                <input type="checkbox" name="verified" required /> I verified
                that this money was received.
              </label>
              {requests.length > 0 && (
                <SubmitButton>Record received payment</SubmitButton>
              )}
              {!requests.length && (
                <p>
                  No eligible confirmed packages yet. Approve a quote and
                  confirm pay on arrival first.
                </p>
              )}
            </form>
          </section>
        </div>
      )}
      <section className="admin-card">
        <h2>Recent offline receipts</h2>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Client</th>
                <th>Received</th>
                <th>Method / reference</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              {receipts.map((r) => (
                <tr key={String(r.id)}>
                  <td>
                    {String(r.name)}
                    <small>{String(r.request_id)}</small>
                  </td>
                  <td>
                    {formatMoney(Number(r.amount_minor), String(r.currency))}
                  </td>
                  <td>
                    {r.method === "bank-transfer" ? "Bank transfer" : "Cash"}
                    <small>{String(r.reference || "Legacy receipt")}</small>
                  </td>
                  <td>{formatDate(r.created_at as string)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!receipts.length && <p>No received payments recorded yet.</p>}
      </section>
    </>
  );
}
