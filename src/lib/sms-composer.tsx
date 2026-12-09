import { useState } from "react";
import { getWorkspace } from "@/lib/store";

const corseMsg = (name: string) =>
  `Bonjour,\n\nJe me permets de vous contacter concernant ${name}.\n\nJe suis un jeune d'Aullène et je crée des sites internet professionnels pour les entreprises. En recherchant des entreprises corses sur Google Maps, je suis tombé sur votre établissement et j'ai remarqué que vous ne disposiez pas actuellement de site internet.\n\nJe réalise des sites adaptés à chaque entreprise, avec un tarif établi sur devis selon le projet, les fonctionnalités souhaitées et le travail nécessaire.\n\nSi cela peut vous intéresser, je serais ravi de vous montrer ce qu'il serait possible de réaliser pour votre entreprise, sans engagement.\n\nCorsica Isula Web`;

const franceMsg = (name: string) =>
  `Bonjour,\n\nJe me permets de vous contacter après avoir découvert votre établissement, ${name}, sur Google.\n\nJ’ai remarqué que vous ne disposiez pas actuellement de site internet et je souhaitais vous proposer mes services.\n\nJe suis créateur de sites internet professionnels au sein de Corsica Isula Web. J’accompagne les professionnels partout en France dans la création de sites modernes et adaptés à leur activité, afin de valoriser leur établissement et de renforcer leur visibilité en ligne.\n\nChaque projet est personnalisé, avec un tarif établi selon vos besoins et les fonctionnalités souhaitées.\n\nSi cela peut vous intéresser, je serais ravi d’échanger avec vous et de vous présenter quelques possibilités, sans engagement.\n\nBien cordialement,\n\nCorsica Isula Web`;

const isCorsicaAddress = (a?: string | null) =>
  !!a && (/\b20\d{3}\b/.test(a) || /\bcorse\b|corsica|\b2[AB]\b/i.test(a));

export function SmsComposer({
  name,
  address,
  onSend,
  onEmpty,
}: {
  name: string;
  address?: string | null;
  onSend: (body: string) => void;
  onEmpty: () => void;
}) {
  const [region, setRegion] = useState<"corse" | "france">(
    isCorsicaAddress(address) ? "corse" : "france",
  );
  const [body, setBody] = useState(() => (region === "corse" ? corseMsg(name) : franceMsg(name)));
  const pick = (r: "corse" | "france") => {
    setRegion(r);
    setBody(r === "corse" ? corseMsg(name) : franceMsg(name));
  };
  const tab = (r: "corse" | "france", label: string) => (
    <button
      type="button"
      onClick={() => pick(r)}
      className={`h-9 flex-1 rounded-lg text-sm font-semibold transition-colors ${
        region === r ? "bg-gold/15 text-gold" : "text-muted-foreground hover:text-foreground"
      }`}
    >
      {label}
    </button>
  );
  return (
    <div className="mt-4 flex flex-col gap-3">
      <div className="flex gap-1 rounded-xl border border-border bg-surface-strong p-1">
        {tab("corse", "Corse")}
        {tab("france", "France")}
      </div>
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        rows={8}
        className="w-full resize-y rounded-xl border border-border bg-surface-strong p-3 text-xs leading-relaxed text-foreground focus:border-gold/50 focus:outline-none"
      />
      <button
        type="button"
        onClick={() => onSend(body)}
        className="flex h-12 w-full items-center justify-center rounded-xl border border-gold/50 bg-gold/10 text-sm font-semibold text-gold transition-colors hover:bg-gold/20"
      >
        Envoyer le SMS
      </button>
      <button
        type="button"
        onClick={onEmpty}
        className="flex h-12 w-full items-center justify-center rounded-xl border border-border bg-surface-strong text-sm font-semibold text-foreground transition-colors hover:bg-surface"
      >
        Accéder aux SMS
      </button>
    </div>
  );
}

const arialMsg = (name: string) =>
  `Bonjour,\n\nJe me permets de vous contacter après avoir découvert votre établissement, ${name}, sur Google.\n\nJ'ai remarqué que vous ne disposiez pas actuellement de site internet et je souhaitais vous proposer mes services.\n\nJe suis créateur de sites internet professionnels au sein d'Arial Studio. J'accompagne les professionnels dans la création de sites web modernes, professionnels et adaptés à leur activité, afin de valoriser leur établissement et de renforcer leur visibilité en ligne.\n\nChaque projet est personnalisé, avec un tarif établi selon vos besoins et les fonctionnalités souhaitées.\n\nSi cela peut vous intéresser, je serais ravi d'échanger avec vous et de vous présenter quelques possibilités, sans engagement.\n\nBien cordialement,\n\nArial Studio`;

export const autoSmsBody = (name: string, address?: string | null) =>
  getWorkspace() === "arial"
    ? arialMsg(name)
    : isCorsicaAddress(address)
      ? corseMsg(name)
      : franceMsg(name);
