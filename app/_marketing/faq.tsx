import { getTranslations } from "next-intl/server";
import { Plus } from "lucide-react";
import { CONTAINER } from "./ui";

type QA = { q: string; a: string };

export async function Faq() {
  const t = await getTranslations("marketing.faq");
  const items = t.raw("items") as QA[];

  return (
    <section id="faq" className="scroll-mt-16 py-20 lg:py-28">
      <div className={`${CONTAINER} grid gap-10 lg:grid-cols-12 lg:gap-8`}>
        <h2 className="mk-headline text-[2rem] text-mk-ink sm:text-[2.5rem] lg:col-span-4 lg:self-start lg:sticky lg:top-24">
          {t("title")}
        </h2>
        <div className="border-b border-mk-rule lg:col-span-8">
          {items.map((item) => (
            <details key={item.q} className="hervia-faq group border-t border-mk-rule">
              <summary className="flex min-h-11 cursor-pointer list-none items-start justify-between gap-6 py-5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mk-signal [&::-webkit-details-marker]:hidden">
                <span className="text-lg font-semibold text-mk-ink">{item.q}</span>
                <Plus
                  className="mt-1 size-5 shrink-0 text-mk-muted transition-transform duration-200 group-open:rotate-45"
                  aria-hidden="true"
                />
              </summary>
              <p className="max-w-[40rem] pb-6 text-base leading-relaxed text-mk-muted">
                {item.a}
              </p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
