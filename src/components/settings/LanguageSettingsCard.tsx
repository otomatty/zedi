import { Languages } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@zedi/ui";
import { useTranslation } from "react-i18next";
import { LanguageSelectField } from "@/components/settings/LanguageSelectField";
import type { UILocale } from "@/types/generalSettings";

export interface LanguageSettingsCardProps {
  locale: UILocale;
  onLocaleChange: (value: UILocale) => void;
}

export function LanguageSettingsCard({ locale, onLocaleChange }: LanguageSettingsCardProps) {
  const { t } = useTranslation();
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Languages className="h-5 w-5" />
          {t("generalSettings.language.title")}
        </CardTitle>
        <CardDescription>{t("generalSettings.language.description")}</CardDescription>
      </CardHeader>
      <CardContent>
        <LanguageSelectField value={locale} onChange={onLocaleChange} id="locale" />
      </CardContent>
    </Card>
  );
}
