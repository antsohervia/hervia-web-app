import { NextResponse, type NextRequest } from "next/server";
import { listCountries, toReferenceLocale } from "@/lib/reference/geo";

/** GET /api/reference/countries?locale=fr → [{ code, name }] trié par nom. */
export function GET(request: NextRequest) {
  const locale = toReferenceLocale(request.nextUrl.searchParams.get("locale"));
  return NextResponse.json(
    { data: listCountries(locale) },
    {
      headers: {
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
      },
    },
  );
}
