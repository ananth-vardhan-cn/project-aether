import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST() {
  return NextResponse.json(
    {
      error: "Self-serve billing portal is not available for Razorpay yet. Contact support for subscription changes.",
    },
    { status: 400 }
  );
}
