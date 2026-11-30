"use client";
import { travelTips } from "@/lib/travel-tips";
import { useT, T } from "@/components/hub/language";
import {
  ArrowUpRight,
  Plus,
  IdCard,
  Wallet,
  TrainFront,
  Smartphone,
  ShieldCheck,
  CloudSun,
  Utensils,
} from "lucide-react";
const icons = [
  IdCard,
  Wallet,
  TrainFront,
  Smartphone,
  ShieldCheck,
  CloudSun,
  Utensils,
];
const tips = travelTips.map((tip, i) => ({ ...tip, icon: icons[i] }));

export function Tips() {
  const t = useT();
  return (
    <section id="tips" className="section tips-section">
      <div className="shell tips-layout">
        <div className="tips-heading">
          <p className="eyebrow">A LITTLE KNOW-HOW GOES A LONG WAY</p>
          <h2>
            <T ru="Приезжайте с любопытством.">Arrive curious.</T>
            <br />
            <em>
              <T ru="Почувствуйте себя дома.">Feel at home.</T>
            </em>
          </h2>
          <p>
            From your first tenge to your first mountain trail, a few useful
            things to know.
          </p>
          <div className="local-note">
            <span>Sälem!</span>
            <p>
              That’s “hello” in Kazakh.
              <br />A lovely place to start.
            </p>
          </div>
        </div>
        <div className="tips-list">
          {tips.map((tip, i) => (
            <details key={t(tip.title)} className="tip">
              <summary>
                <tip.icon size={21} strokeWidth={1.5} />
                <span>{t(tip.title)}</span>
                <span className="tip-number">0{i + 1}</span>
                <Plus className="tip-plus" size={18} />
              </summary>
              <div className="tip-body">
                <p>{t(tip.text)}</p>
                <a href={tip.url} target="_blank" rel="noopener noreferrer">
                  {t(tip.source)}
                  <ArrowUpRight size={13} />
                </a>
              </div>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
