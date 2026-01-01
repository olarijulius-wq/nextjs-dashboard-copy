import { NextResponse } from "next/server";
import Stripe from "stripe";
import postgres from "postgres";

export const runtime = "nodejs";

// Stripe client (no need to set apiVersion for MVP)
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY as string);

// DB client (same as in actions.ts)
const sql = postgres(process.env.POSTGRES_URL!, { ssl: "require" });

export async function POST(req: Request) {
  const sig = req.headers.get("stripe-signature");
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!sig) {
    return NextResponse.json({ error: "Missing stripe-signature header" }, { status: 400 });
  }
  if (!webhookSecret) {
    return NextResponse.json({ error: "Missing STRIPE_WEBHOOK_SECRET" }, { status: 500 });
  }

  // IMPORTANT: use raw body for Stripe signature verification
  const body = await req.text();

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, sig, webhookSecret);
  } catch (err: any) {
    return NextResponse.json(
      { error: `Webhook signature verification failed: ${err.message}` },
      { status: 400 },
    );
  }

  try {
    // Fired when Checkout completes successfully
    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;

      const userEmail = session.metadata?.userEmail;
      const customerId =
        typeof session.customer === "string" ? session.customer : session.customer?.id;

      const subscriptionId =
        typeof session.subscription === "string"
          ? session.subscription
          : session.subscription?.id;

      if (!userEmail) {
        return NextResponse.json({ error: "Missing metadata.userEmail" }, { status: 400 });
      }

      // Mark user as Pro
      const updated = await sql`
        update public.users
        set
          is_pro = true,
          stripe_customer_id = coalesce(${customerId ?? null}, stripe_customer_id),
          stripe_subscription_id = coalesce(${subscriptionId ?? null}, stripe_subscription_id),
          subscription_status = 'active'
        where email = ${userEmail}
        returning email, is_pro;
      `;

      if (updated.length === 0) {
        return NextResponse.json(
          { error: `No user found with email: ${userEmail}` },
          { status: 404 },
        );
      }
    }

    return NextResponse.json({ received: true });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message ?? "Webhook handler failed" },
      { status: 500 },
    );
  }
}