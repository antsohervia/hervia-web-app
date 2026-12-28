import { getTranslations } from "next-intl/server";
import { CONTAINER } from "./ui";

type Item = { title: string; body: string };

export async function More() {
  const t = await getTranslations("marketing.more");
  const items = t.raw("items") as Item[];

  return (
    <section className="bg-mk-paper py-20 lg:py-24">
      <div className={CONTAINER}>
        <h2 className="mk-headline text-[2rem] text-mk-ink sm:text-[2.5rem]">{t("title")}</h2>
        <dl className="mt-10 grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <div key={item.title} className="border-t border-mk-rule pt-5 pb-8">
              <dt className="text-lg font-bold text-mk-ink">{item.title}</dt>
              <dd className="mt-2 text-base leading-relaxed text-mk-muted">{item.body}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
