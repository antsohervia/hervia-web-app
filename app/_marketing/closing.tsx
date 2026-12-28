import { getTranslations } from "next-intl/server";
import { BUTTON_PRIMARY, CONTACT_EMAIL, CONTAINER, demoHref } from "./ui";

export async function Closing() {
  const t = await getTranslations("marketing");

  return (
    <section className="bg-mk-ink py-20 text-white lg:py-28">
      <div className={CONTAINER}>
        <h2 className="mk-display max-w-4xl text-balance text-[2.25rem] sm:text-[3rem] lg:text-[3.75rem]">
          {t("closing.title")}
        </h2>
        <p className="mt-6 max-w-xl text-lg leading-relaxed text-mk-night-muted">
          {t("closing.body")}
        </p>
        <div className="mt-9 flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-6">
          <a
            href={demoHref(t("demoSubject"))}
            className={BUTTON_PRIMARY.replace(
              "focus-visible:outline-mk-signal",
              "focus-visible:outline-white",
            )}
          >
            {t("closing.cta")}
          </a>
          <p className="text-base text-mk-night-muted">
            {t("closing.orWrite")}{" "}
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="font-medium text-white underline decoration-mk-night-muted underline-offset-4 hover:decoration-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              {CONTACT_EMAIL}
            </a>
          </p>
        </div>
      </div>
    </section>
  );
}
