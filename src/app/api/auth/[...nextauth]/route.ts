import { handlers, configured } from "@/auth";
function unavailable() {
  return Response.json({ error: "unavailable" }, { status: 503 });
}
export const GET = configured ? handlers.GET : unavailable;
export const POST = configured ? handlers.POST : unavailable;
