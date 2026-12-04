"use client";
import { pick, useLanguage } from "@/components/hub/language";

export function PrintButton() {
  const { lang } = useLanguage();
  return (
    <button type="button" className="button button-accent" onClick={() => window.print()}>
      {pick(lang, { en: "Print / save as PDF", ru: "Печать / сохранить PDF", kk: "Басып шығару / PDF" })}
    </button>
  );
}
