import React from "react";
import { Share2 } from "lucide-react";
import { getCoverImageUrl, getImageSrcSet } from "../../lib/imageUrl";
import { headingStyleProps } from "../../lib/headingStyle";
import { t } from "../../i18n/index.js";

export default function ArticleHero({
  article,
  authorName,
  readMinutes = 1,
  readEmoji = "☕️",
  onOpenImage,
  onShare,
}) {
  const heroSrc = getCoverImageUrl(article, {
    width: 2400,
    quality: "auto:good",
  }) || null;
  const originalHeroSrc = (article.cover || heroSrc || "").trim() || null;
  const subtitle = article.subtitle?.trim?.() || "";
  const heroCaption = article.title || article.subtitle || "";

  return (
    <header className={`uf-reader-hero relative flex items-center justify-center overflow-hidden ${heroSrc ? "uf-reader-hero--image" : "uf-reader-hero--text"}`}>
      <div className="absolute inset-0 z-0 scale-105">
        {heroSrc ? (
          <img
            src={heroSrc}
            srcSet={getImageSrcSet(article.cover || heroSrc, [640, 960, 1600, 2400])}
            sizes="100vw"
            data-original-src={originalHeroSrc || undefined}
            data-caption={heroCaption || undefined}
            className="w-full h-full object-cover opacity-40 dark:opacity-20 blur-[2px] cursor-zoom-in"
            alt={article.title || ""}
            loading="eager"
            fetchPriority="high"
            decoding="async"
            onClick={(event) => {
              event.stopPropagation();
              onOpenImage?.({
                src: originalHeroSrc || event.currentTarget.currentSrc || event.currentTarget.src,
                alt: article.title || "",
                caption: heroCaption || null,
              });
            }}
          />
        ) : null}
        <div className="pointer-events-none absolute inset-0 bg-linear-to-b from-transparent via-[#fcfcfc]/50 to-[#fcfcfc] dark:via-zinc-950/50 dark:to-zinc-950" />
      </div>

      <div className="relative z-10 text-center max-w-4xl px-6">
        <span className="text-[10px] font-black tracking-[0.5em] uppercase text-[#004aad] mb-8 inline-block bg-[#004aad]/10 px-4 py-1 rounded">
          {article.category}
        </span>

        <h1 className="uf-article-title dark:text-white break-keep whitespace-pre-line" {...headingStyleProps(article.headingStyle, "title")}>
          {article.title}
        </h1>

        {subtitle ? (
          <p {...headingStyleProps(article.headingStyle, "subtitle")} className="uf-article-subtitle mt-6 max-w-3xl mx-auto text-sm sm:text-lg md:text-xl font-light leading-relaxed whitespace-pre-line text-zinc-500 dark:text-zinc-300">
            {subtitle}
          </p>
        ) : null}

        <div className="mt-12 flex items-center justify-center gap-3 sm:gap-4 text-[11px] sm:text-xs font-bold tracking-widest text-zinc-600 dark:text-zinc-300 uppercase italic flex-wrap">
          <span>By {authorName || article.author || "Kim Jae Woo"}</span>
          <div className="w-1 h-1 bg-zinc-300 rounded-full" />
          <span>Archive No.{article.editionNo}</span>
          <div className="w-1 h-1 bg-zinc-300 rounded-full" />
          <span>
            {readEmoji} {t("예상 {n}분", { n: readMinutes })}
          </span>
        </div>

        {/* The side rail (with its share button) only exists on xl screens. */}
        {onShare ? (
          <button type="button" onClick={onShare}
            className="xl:hidden mt-8 inline-flex items-center gap-2 min-h-11 px-5 rounded-full border border-zinc-300 dark:border-zinc-700 text-xs font-bold tracking-widest text-zinc-600 dark:text-zinc-300 hover:text-[#004aad] hover:border-[#004aad]">
            <Share2 size={15} aria-hidden="true" />{" "}{t("공유하기")}
          </button>
        ) : null}
      </div>
    </header>
  );
}
