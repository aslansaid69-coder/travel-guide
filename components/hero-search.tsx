"use client";
import { Search } from "lucide-react";
import { pick, useLanguage } from "@/components/hub/language";

/** Hero search: a plain GET form, so it also works before JavaScript loads. */
export function HeroSearch() {
  const { lang } = useLanguage();
  const label = pick(lang, {
    en: "Lakes, canyons, museums…",
    ru: "Озёра, каньоны, музеи…",
    kk: "Көлдер, шатқалдар, мұражайлар…",
  });
  return (
    <form className="hero-search" action="/explore" method="get" role="search">
      <label className="sr-only" htmlFor="hero-q">
        {pick(lang, { en: "Search places", ru: "Поиск мест", kk: "Орындарды іздеу" })}
      </label>
      <Search size={18} aria-hidden />
      <input id="hero-q" name="q" type="search" placeholder={label} maxLength={80} autoComplete="off" />
      <button type="submit" className="button button-accent">
        {pick(lang, { en: "Search", ru: "Найти", kk: "Іздеу" })}
      </button>
    </form>
  );
}
