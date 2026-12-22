// src/Pages/AboutPage.jsx
import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Zap, Layers, ArrowRight } from "lucide-react";

import StreamingText from "../components/StreamingText";
import CanvasParticleTypography from "../components/CanvasParticleTypography";
import { getCoverImageUrl } from "../lib/imageUrl";
import usePublicArticleIndex from "../hooks/usePublicArticleIndex";
import { t } from "../i18n/index.js";

const AboutPage = ({ isDarkMode }) => {
  const accent = isDarkMode ? "#6ea8ff" : "#004aad";
  const { articles } = usePublicArticleIndex({ localize: true });
  const latest = articles[0];
  const latestCover = latest && getCoverImageUrl(latest, { width: 1200 });
  const [activeSection, setActiveSection] = useState("hero");

  const sections = useMemo(
    () => [
      { id: "hero", label: "Cover" },
      { id: "statement", label: "Statement" },
      { id: "features", label: "Features" },
      { id: "vision", label: "Vision" },
      { id: "cta", label: "CTA" },
    ],
    []
  );

  // ✅ Reveal + Section tracking (한 번만 + reduced motion)
  useEffect(() => {
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Reveal
    const revealObserver = new IntersectionObserver(
      (entries, obs) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("opacity-100", "translate-y-0");
            entry.target.classList.remove("opacity-0", "translate-y-10");
            // ✅ 한 번만
            obs.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );

    // Active section indicator
    const sectionObserver = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => (b.intersectionRatio || 0) - (a.intersectionRatio || 0))[0];
        if (visible?.target?.id) setActiveSection(visible.target.id);
      },
      { threshold: [0.25, 0.4, 0.55] }
    );

    // reduce motion이면 reveal 애니메이션을 즉시 적용
    const revealEls = document.querySelectorAll("[data-reveal='1']");
    revealEls.forEach((el) => {
      if (reduce) {
        el.classList.add("opacity-100", "translate-y-0");
        el.classList.remove("opacity-0", "translate-y-10");
      } else {
        revealObserver.observe(el);
      }
    });

    const sectionEls = document.querySelectorAll("[data-section='1']");
    sectionEls.forEach((el) => sectionObserver.observe(el));

    return () => {
      revealObserver.disconnect();
      sectionObserver.disconnect();
    };
  }, []);

  return (
    <div className="min-h-screen bg-[var(--uf-bg)] text-[var(--uf-text)] font-sans selection:bg-[#004aad]/10 selection:text-[var(--uf-ink-blue)]">
      {/* 배경 그리드 패턴(아주 약하게) */}
      <div
        className="fixed inset-0 pointer-events-none opacity-[0.03] z-0"
        style={{
          backgroundImage:
            "linear-gradient(var(--uf-text) 1px, transparent 1px), linear-gradient(90deg, var(--uf-text) 1px, transparent 1px)",
          backgroundSize: "50px 50px",
        }}
      />

      {/* ✅ Side Indicator (목차 인디케이터) */}
      <aside className="hidden min-[1600px]:block fixed right-10 top-1/2 -translate-y-1/2 z-30">
        <div className="flex flex-col gap-4 text-[10px] font-black tracking-[0.5em] uppercase">
          {sections.map((s) => (
            <a
              key={s.id}
              href={`#${s.id}`}
              className={`flex items-center gap-3 transition ${
                activeSection === s.id ? "text-[var(--uf-ink-blue)] opacity-100" : "text-[var(--uf-muted)] opacity-60 hover:opacity-100"
              }`}
            >
              <span className={`h-px w-10 ${activeSection === s.id ? "bg-[#004aad]" : "bg-zinc-300"}`} />
              <span className="italic">{s.label}</span>
            </a>
          ))}
        </div>
      </aside>

      {/* --- [섹션 1] HERO --- */}
      <section
        id="hero"
        data-section="1"
        className="relative h-screen flex flex-col justify-center items-center overflow-hidden border-b border-[var(--uf-border)]"
      >
        {/* (배경) StreamingText: 배경화 + 중앙 홀(실루엣 방해 최소화) */}
        <div className="absolute inset-0 z-0 opacity-100" style={isDarkMode ? { "--uf-stream-blend": "normal" } : undefined}>
          <StreamingText
            opacity={0.11}
            color={accent}
            hole={{ x: 50, y: 45, w: 50, h: 46 }}
          />
        </div>

        {/* (추가) Canvas Particle Typography */}
        <CanvasParticleTypography
          text="U#"
          color={accent}
          density={7}
          className="absolute inset-0 z-1 opacity-[0.35]"
        />

        {/* Hero Content */}
        <div
          data-reveal="1"
          className="relative z-10 text-center px-6 transition-all duration-1000 transform opacity-0 translate-y-10"
        >
          <span className="inline-block mb-6 px-4 py-1 border border-current text-[10px] font-black tracking-[0.4em] uppercase">
            Publishing Unit
          </span>
          <h1 className="text-[120px] md:text-[180px] font-black leading-none mb-8 tracking-tighter italic">
            U<span className="text-[var(--uf-ink-blue)]">#</span>
          </h1>
          <p className="max-w-2xl mx-auto text-lg md:text-2xl font-medium text-[var(--uf-muted)] leading-relaxed break-keep">
            {t("#은 에디션이자 해시태그를 의미하며,")}<br />
            {t("우리의 모든 기록은 고유한 번호를 부여받아 역사로 축적됩니다.")}
          </p>
        </div>

        {/* ✅ Hero TOC (목차 레이어) */}
        <div className="absolute bottom-10 left-1/2 -translate-x-1/2 z-20 w-full px-6">
          <div className="max-w-5xl mx-auto flex flex-wrap justify-center gap-4 text-[10px] font-black tracking-[0.5em] uppercase italic">
            {sections.slice(1).map((s) => (
              <a
                key={s.id}
                href={`#${s.id}`}
                className="px-5 py-3 rounded-full border border-[var(--uf-border)] bg-[var(--uf-surface)]/60 backdrop-blur hover:border-[var(--uf-ink-blue)] hover:text-[var(--uf-ink-blue)] transition"
              >
                {s.label}
              </a>
            ))}
          </div>
        </div>
      </section>

      {/* --- [섹션 2] PHILOSOPHY --- */}
      <section id="statement" data-section="1" className="py-32 px-6 bg-[var(--uf-surface)] relative z-10">
        <div data-reveal="1" className="max-w-[820px] mx-auto transition-all duration-1000 transform opacity-0 translate-y-10">
          <span className="text-[var(--uf-ink-blue)] font-serif italic text-sm mb-4 block">Statement. 01</span>
          <h2 className="text-4xl md:text-6xl font-black mb-12 leading-[1.15] tracking-tighter break-keep">
            {t("기록하는 갤러리")}<br />{t("언프레임 독립출판 'U#'")}
          </h2>

          <div className="space-y-8 text-xl md:text-2xl text-[var(--uf-muted)] leading-loose break-keep font-light">
            <p>
              {t("예술은 완성된 결과만으로 존재하지 않고, 그 이전에 머물렀던")}
              <span className="relative inline-block px-1 font-bold text-[var(--uf-text)] z-10">
                {t("질문과 감각")}
                <span className="absolute bottom-1 left-0 w-full h-3 bg-[#004aad]/10 -z-10" />
              </span>{t("들이 서로 엮이며 하나의 흐름을 이룹니다.")}
            </p>
            <p>
              {t("U#은 독립출판의 형식을 통해 전시의 과정과 그 이면의 생각을 기록하며, 이 기록은 관객과 자연스럽게 이어지는 대화가 됩니다.")}
            </p>
            <p className="text-[var(--uf-muted)] text-lg">
              {t("디렉터가 전시의 과정을 직접 담아 정기적으로 소통하고, 관람객의 방명록을 리캡하여 전시 현장의 경험을 간직할 수 있도록 합니다.")}
            </p>
          </div>
        </div>
      </section>

      {/* --- [섹션 3] FEATURES --- */}
      <section id="features" data-section="1" className="py-32 bg-[var(--uf-bg)] relative z-10">
        <div className="max-w-[1200px] mx-auto px-6">
          {/* 섹션 라벨/헤더(매거진 리듬) */}
          <div data-reveal="1" className="transition-all duration-700 transform opacity-0 translate-y-10">
            <p className="text-[10px] font-black tracking-[0.6em] uppercase italic text-[var(--uf-muted)]">/ FEATURES</p>
            <div className="mt-6 h-px w-full bg-[var(--uf-border)]" />
          </div>

          <div className="mt-12 grid md:grid-cols-2 gap-8">
            {[
              { no: "01", title: t("전시 그 이면의 생각"), desc: t("독립출판의 형식을 통해 전시의 과정과 이면의 고뇌를 기록합니다.") },
              { no: "02", title: t("디렉터의 정기 소통"), desc: t("기획자가 직접 제작 과정과 비하인드 스토리를 담아 관객과 대화합니다.") },
              { no: "03", title: t("관람객 방명록 리캡"), desc: t("전시를 완성하는 관객의 시선을 다시 엮어 하나의 역사로 기록합니다.") },
              { no: "Vision", title: t("쌓이는 역사"), desc: t("빠르게 소비되지 않는, 다시 읽고 참고할 수 있는 기록을 남깁니다.") },
            ].map((item, idx) => (
              <div
                key={idx}
                data-reveal="1"
                className="transition-all duration-700 transform opacity-0 translate-y-10 bg-[var(--uf-surface)] border border-[var(--uf-border)] p-12 hover:border-[var(--uf-ink-blue)] hover:-translate-y-2 group"
              >
                <span className="text-[var(--uf-ink-blue)] font-serif italic text-sm mb-4 block">Feature. {item.no}</span>
                <h4 className="text-2xl font-bold mb-6 group-hover:text-[var(--uf-ink-blue)] transition-colors">{item.title}</h4>
                <p className="text-[var(--uf-muted)] leading-relaxed break-keep">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* --- [섹션 4] EDITORIAL VISION --- */}
      <section id="vision" data-section="1" className="py-32 bg-[var(--uf-surface)] relative z-10 overflow-hidden">
        <div className="max-w-[1200px] mx-auto px-6 grid md:grid-cols-2 gap-20 items-center">
          <div data-reveal="1" className="transition-all duration-1000 transform opacity-0 translate-y-10">
            <span className="text-[var(--uf-ink-blue)] font-serif italic text-sm mb-4 block">Editorial Vision</span>
            <h3 className="text-4xl md:text-5xl font-black mb-10 tracking-tighter leading-tight">
              {t("웹 매거진에서")}<br />{t("영원한 기록으로.")}
            </h3>
            <p className="text-lg text-[var(--uf-muted)] mb-12 leading-relaxed break-keep">
              {t("U#은 유연한")}{" "}<b>{t("디지털 매거진")}</b>{" "}{t("형태로 먼저 관객을 만납니다. 온라인에서 정제된 기록들은 향후 피지컬 에디션으로 다시 태어나 우리 곁에 영원히 머뭅니다.")}
            </p>

            {/* “프로세스” 느낌을 카드화(텍스트 유지, UI만 정리) */}
            <div className="space-y-6">
              <div className="flex gap-4">
                <div className="bg-[#004aad] text-white p-2 h-fit rounded"><Zap size={18} /></div>
                <div>
                  <h5 className="font-bold">{t("실시간 전시 아카이빙")}</h5>
                  <p className="text-sm text-[var(--uf-muted)]">{t("전시 비하인드 스토리를 실시간으로 업데이트합니다.")}</p>
                </div>
              </div>
              <div className="flex gap-4">
                <div className="bg-[#004aad] text-white p-2 h-fit rounded"><Layers size={18} /></div>
                <div>
                  <h5 className="font-bold">{t("인터랙티브 콘텐츠")}</h5>
                  <p className="text-sm text-[var(--uf-muted)]">{t("영상과 입체적 기록을 통해 예술을 경험합니다.")}</p>
                </div>
              </div>
            </div>
          </div>

          <div data-reveal="1" className="transition-all duration-1000 transform opacity-0 translate-y-10">
            {latest ? (
              <Link to={`/article/${latest.editionNo}`} className="group block border-2 border-current p-4 bg-[var(--uf-bg)] shadow-[20px_20px_0px_0px_rgba(0,74,173,0.1)]">
                {latestCover ? <img src={latestCover} alt="" loading="lazy" decoding="async" className="w-full aspect-16/10 object-cover bg-[var(--uf-surface-strong)]" /> : null}
                <p className="mt-5 text-xs font-bold text-[var(--uf-ink-blue)]">{t("최근 기록")} · No.{latest.editionNo}</p>
                <h4 className="mt-2 text-xl md:text-2xl font-bold leading-snug break-keep group-hover:underline underline-offset-4">{latest.title}</h4>
              </Link>
            ) : null}
          </div>
        </div>
      </section>

      {/* --- [섹션 5] CTA --- */}
      <section id="cta" data-section="1" className="py-40 text-center relative z-10">
        <div data-reveal="1" className="transition-all duration-1000 transform opacity-0 translate-y-10">
          <div className="w-20 h-px bg-current mx-auto mb-12" />
          <h3 className="text-3xl md:text-5xl font-black mb-16 uppercase tracking-widest italic">
            The History is Expanding.
          </h3>
          <a
            href="https://www.instagram.com/unframe.kr"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-4 bg-[#004aad] text-white px-10 py-5 rounded-full font-bold hover:bg-black transition-all shadow-xl hover:scale-105 active:scale-95"
          >
            {t("최신 소식 받아보기 (Instagram)")}{" "}<ArrowRight size={20} />
          </a>
        </div>
      </section>
    </div>
  );
};

export default AboutPage;