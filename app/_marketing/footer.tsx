import { getTranslations } from "next-intl/server";
import { Logo } from "./logo";
import { CONTAINER, LINK_FOCUS } from "./ui";

type FooterLink = { label: string; href: string };
type FooterColumn = { title: string; links: FooterLink[] };

export async function Footer() {
  const t = await getTranslations("marketing.footer");
  const columns = t.raw("columns") as FooterColumn[];
  const year = new Date().getFullYear();

  return (
    <footer className="border-t border-mk-rule bg-white text-mk-ink">
      <div className={`${CONTAINER} py-14`}>
        <div className="grid gap-10 lg:grid-cols-12 lg:gap-8">
          <div className="lg:col-span-5">
            <Logo />
            <p className="mt-4 max-w-xs text-base leading-relaxed text-mk-muted">
              {t("tagline")}
            </p>
          </div>

          <div className="grid gap-8 sm:grid-cols-3 lg:col-span-7">
            {columns.map((col, i) => (
              <nav key={col.title} aria-labelledby={`footer-col-${i}`}>
                <h2 id={`footer-col-${i}`} className="text-sm font-semibold">
                  {col.title}
                </h2>
                <ul className="mt-3">
                  {col.links.map((link) => (
                    <li key={link.href}>
                      <a
                        href={link.href}
                        className={`inline-flex min-h-10 items-center rounded-sm text-sm text-mk-muted transition-colors hover:text-mk-ink ${LINK_FOCUS}`}
                      >
                        {link.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>
        </div>

        <div className="mt-12 flex flex-col gap-2 border-t border-mk-rule pt-6 text-sm text-mk-muted sm:flex-row sm:justify-between">
          <p>{t("legal", { year })}</p>
          <p>{t("hosting")}</p>
        </div>
      </div>
    </footer>
  );
}
