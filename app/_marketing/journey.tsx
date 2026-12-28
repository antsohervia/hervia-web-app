import { getTranslations } from "next-intl/server";
import { CONTAINER } from "./ui";

type Actor = "client" | "team" | "auto";
type Step = { actor: Actor; title: string; body: string };

/** Le repère de chaque étape indique qui agit : le client, l'équipe ou l'outil. */
const MARKER: Record<Actor, string> = {
  client: "border-2 border-mk-ink bg-white text-mk-ink",
  team: "bg-mk-signal text-white",
  auto: "bg-mk-ink text-white",
};

export async function Journey() {
  const t = await getTranslations("marketing.journey");
  const steps = t.raw("steps") as Step[];

  return (
    <section id="journey" className="scroll-mt-16 bg-mk-paper py-20 lg:py-28">
      <div className={CONTAINER}>
        <div className="grid gap-6 lg:grid-cols-12 lg:gap-8">
          <h2 className="mk-headline text-balance text-[2rem] text-mk-ink sm:text-[2.5rem] lg:col-span-7 lg:text-5xl">
            {t("title")}
          </h2>
          <p className="max-w-xl text-lg leading-relaxed text-mk-muted lg:col-span-5 lg:self-end">
            {t("intro")}
          </p>
        </div>

        <ol className="mt-14 lg:mt-20 lg:grid lg:grid-cols-5">
          {steps.map((step, i) => {
            const isLast = i === steps.length - 1;
            return (
              <li
                key={i}
                className="relative grid grid-cols-[2.5rem_1fr] gap-x-5 pb-10 last:pb-0 lg:block lg:pr-8 lg:pb-0"
              >
                {!isLast && (
                  <>
                    <span
                      aria-hidden="true"
                      className="absolute top-10 bottom-0 left-[1.1875rem] w-0.5 bg-mk-ink/15 lg:hidden"
                    />
                    <span
                      aria-hidden="true"
                      className="absolute top-[1.1875rem] right-0 left-10 hidden h-0.5 bg-mk-ink/15 lg:block"
                    />
                  </>
                )}

                <span
                  aria-hidden="true"
                  className={`relative grid size-10 place-items-center rounded-full text-base font-bold tabular-nums ${MARKER[step.actor]}`}
                >
                  {i + 1}
                </span>

                <div className="pt-1.5 lg:pt-6">
                  <p className="text-sm text-mk-muted">{t(`actors.${step.actor}`)}</p>
                  <h3 className="mt-1 text-lg font-bold leading-snug text-mk-ink">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-base leading-relaxed text-mk-muted">
                    {step.body}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
