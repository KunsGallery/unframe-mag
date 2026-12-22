import { recordDay } from "../lib/popularity.js";

export default async function popularitySnapshot() {
  try {
    console.log("[popularity] snapshot", JSON.stringify(await recordDay()));
  } catch (error) {
    console.error("[popularity] snapshot failed:", error?.message || error);
    return new Response(null, { status: 500 });
  }
  return new Response(null, { status: 204 });
}

// Every three hours in UTC; 15:05 UTC is 00:05 in Korea. The later runs only
// matter when an earlier one failed that day.
export const config = { schedule: "5 */3 * * *" };
