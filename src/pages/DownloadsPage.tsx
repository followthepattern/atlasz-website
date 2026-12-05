import { useTranslation } from "react-i18next";
import { Heading, Subheading } from "@/components/ui/Heading";
import { Text } from "@/components/ui/Text";
import { StoreBadges } from "@/components/StoreBadges";
import { WINDOWS_INSTALLER_URL } from "@/appLinks";

function AppCard({
  name,
  platforms,
  description,
  children,
}: {
  name: string;
  platforms: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <li className="flex flex-col gap-3 rounded-xl border border-hairline p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <Subheading>{name}</Subheading>
        <span className="text-xs text-muted">{platforms}</span>
      </div>
      <Text>{description}</Text>
      <div className="pt-1">{children}</div>
    </li>
  );
}

/**
 * The apps a customer can install. The reading column, the header and the
 * reduced footer are DocumentLayout's.
 */
export function DownloadsPage() {
  const { t } = useTranslation();

  return (
    <>
      <div className="flex flex-col gap-2">
        <Heading>{t("downloads.title")}</Heading>
        <Text className="text-base">{t("downloads.intro")}</Text>
      </div>

      <ul className="flex flex-col gap-4">
        <AppCard
          name={t("downloads.apps.mobile.name")}
          platforms="iOS · Android"
          description={t("downloads.apps.mobile.description")}
        >
          <StoreBadges />
        </AppCard>
        <AppCard
          name={t("downloads.apps.desktop.name")}
          platforms="Windows"
          description={t("downloads.apps.desktop.description")}
        >
          <a
            href={WINDOWS_INSTALLER_URL}
            className="inline-flex rounded-lg bg-fg px-4 py-2.5 text-sm font-medium text-canvas hover:opacity-85"
          >
            {t("downloads.apps.desktop.windows")}
          </a>
        </AppCard>
      </ul>
    </>
  );
}
