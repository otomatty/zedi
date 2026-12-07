import React from "react";
import { Label } from "@zedi/ui";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@zedi/ui";
import { useTranslation } from "react-i18next";
import { LOCALE_OPTIONS, type UILocale } from "@/types/generalSettings";

export interface LanguageSelectFieldProps {
  value: UILocale;
  onChange: (value: UILocale) => void;
  id?: string;
  labelId?: string;
  disabled?: boolean;
}

export const LanguageSelectField: React.FC<LanguageSelectFieldProps> = ({
  value,
  onChange,
  id = "locale",
  labelId,
  disabled = false,
}) => {
  const { t } = useTranslation();

  return (
    <div className="space-y-2">
      <Label id={labelId} htmlFor={id}>
        {t("generalSettings.language.label")}
      </Label>
      <Select value={value} onValueChange={(v) => onChange(v as UILocale)} disabled={disabled}>
        <SelectTrigger id={id} className="w-full" aria-labelledby={labelId}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {LOCALE_OPTIONS.map((opt) => (
            <SelectItem key={opt.value} value={opt.value}>
              {t(`generalSettings.locales.${opt.value}`)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
};
