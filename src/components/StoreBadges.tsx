import { useTranslation } from "react-i18next";
import { APP_STORE_URL, GOOGLE_PLAY_URL } from "@/appLinks";
import appStoreBadgeEnglish from "@/assets/storeBadges/app-store-en.svg";
import appStoreBadgeHungarian from "@/assets/storeBadges/app-store-hu.svg";
import googlePlayBadgeEnglish from "@/assets/storeBadges/google-play-en.png";
import googlePlayBadgeHungarian from "@/assets/storeBadges/google-play-hu.png";

/* The stores' official badges, unmodified as their guidelines ask, in the
   page's language. */
export function StoreBadges({ className = "" }: { className?: string }) {
  const { t, i18n } = useTranslation();
  const hungarian = i18n.resolvedLanguage === "hu";
  const badges = [
    {
      href: APP_STORE_URL,
      src: hungarian ? appStoreBadgeHungarian : appStoreBadgeEnglish,
      alt: t("downloads.badges.appStore"),
    },
    {
      href: GOOGLE_PLAY_URL,
      src: hungarian ? googlePlayBadgeHungarian : googlePlayBadgeEnglish,
      alt: t("downloads.badges.googlePlay"),
    },
  ];
  return (
    <div className={`flex flex-wrap items-center gap-3 ${className}`}>
      {badges.map((badge) => (
        <a
          key={badge.href}
          href={badge.href}
          target="_blank"
          rel="noopener noreferrer"
          className="transition-opacity hover:opacity-80"
        >
          <img src={badge.src} alt={badge.alt} className="h-10 w-auto" />
        </a>
      ))}
    </div>
  );
}
