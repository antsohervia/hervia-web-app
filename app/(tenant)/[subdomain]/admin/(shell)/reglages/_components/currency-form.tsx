"use client";

import { useActionState, useEffect } from "react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { CurrencySelect } from "@/components/reference/reference-selects";
import { toReferenceLocale } from "@/lib/reference/geo";
import type { UpdateTenantCurrencyState } from "@/lib/validations/tenant";
import { updateTenantCurrencyAction } from "../_actions";

export function CurrencyForm({
  subdomain,
  currency,
  readOnly,
}: {
  subdomain: string;
  currency: string;
  readOnly: boolean;
}) {
  const t = useTranslations("settings.company");
  const locale = toReferenceLocale(useLocale());
  const [state, action, pending] = useActionState<
    UpdateTenantCurrencyState,
    FormData
  >(updateTenantCurrencyAction, {});

  useEffect(() => {
    if (state?.ok) toast.success(t("saved"));
    if (state?.errors?._form?.[0]) toast.error(state.errors._form[0]);
  }, [state, t]);

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="subdomain" value={subdomain} />

      {state?.errors?._form?.[0] ? (
        <Alert variant="destructive">
          <AlertDescription>{state.errors._form[0]}</AlertDescription>
        </Alert>
      ) : null}

      <div className="space-y-2">
        <Label htmlFor="defaultCurrency">{t("currency")}</Label>
        <CurrencySelect
          id="defaultCurrency"
          name="defaultCurrency"
          defaultValue={currency}
          locale={locale}
          loadingLabel={t("loading")}
          disabled={readOnly}
          required
        />
        <p className="text-xs text-muted-foreground">{t("currencyHint")}</p>
        {state?.errors?.defaultCurrency?.[0] ? (
          <p className="text-xs text-destructive">
            {state.errors.defaultCurrency[0]}
          </p>
        ) : null}
      </div>

      <Button
        type="submit"
        disabled={pending || readOnly}
        className="w-full sm:w-auto"
      >
        {pending ? t("saving") : t("save")}
      </Button>
    </form>
  );
}
