import { createFileRoute } from "@tanstack/react-router";

/**
 * Sert une vCard en « inline » : sur iPhone/iOS, Safari ouvre directement
 * la fiche « Nouveau contact » préremplie (pas de téléchargement).
 */
export const Route = createFileRoute("/api/public/vcf")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const name = (url.searchParams.get("name") || "Contact")
          .replace(/[\r\n;,]/g, " ")
          .trim()
          .slice(0, 120);
        const phone = (url.searchParams.get("phone") || "").replace(/[^\d+]/g, "");
        const address = (url.searchParams.get("address") || "").replace(/[\r\n]/g, " ").slice(0, 200);
        const notes = (url.searchParams.get("notes") || "").replace(/[\r\n]/g, " ").slice(0, 500);

        const vcard = [
          "BEGIN:VCARD",
          "VERSION:3.0",
          `N:${name};;;;`,
          `FN:${name}`,
          `ORG:${name}`,
          phone ? `TEL;TYPE=CELL,VOICE:${phone}` : "",
          address ? `ADR;TYPE=WORK:;;${address};;;;` : "",
          notes ? `NOTE:${notes}` : "",
          "END:VCARD",
        ]
          .filter(Boolean)
          .join("\r\n");

        return new Response(vcard, {
          headers: {
            "Content-Type": "text/vcard; charset=utf-8",
            "Content-Disposition": `inline; filename="${name}.vcf"`,
            "Cache-Control": "no-store",
          },
        });
      },
    },
  },
});
