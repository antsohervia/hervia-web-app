import { NextResponse, type NextRequest } from "next/server";
import { listCurrencies, toReferenceLocale } from "@/lib/reference/geo";

/** GET /api/reference/currencies?locale=fr → [{ code, name, symbol }] MGA, EUR, USD, CNY. */
export function GET(request: NextRequest) {
  const locale = toReferenceLocale(request.nextUrl.searchParams.get("locale"));
  return NextResponse.json(
    { data: listCurrencies(locale) },
    {
      headers: {
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
      },
    },
  );
}
