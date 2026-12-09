import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/**
 * Appelé chaque minute par la planification : envoie une notification push
 * pour chaque rappel arrivé à échéance et n'ayant pas encore été notifié.
 */
export const Route = createFileRoute("/api/public/hooks/send-reminders")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Autorisé soit par le secret de planification, soit par la clé publique du projet.
        const apiKey = request.headers.get("apikey");
        const expectedKey = process.env["SUPABASE_PUBLISHABLE_KEY"];
        if (!expectedKey || apiKey !== expectedKey) {
          const unauthorized = await authenticateCronRequest(request);
          if (unauthorized) return unauthorized;
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { sendPush } = await import("@/lib/push.server");

        const now = new Date();
        const since = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();

        const { data: rows, error } = await supabaseAdmin
          .from("prospect_records")
          .select("key, prospect, contact_phone, next_follow_up_at, reminder_sent_for")
          .not("next_follow_up_at", "is", null)
          .lte("next_follow_up_at", now.toISOString())
          .gte("next_follow_up_at", since)
          .limit(200);

        if (error) return Response.json({ error: error.message }, { status: 500 });

        const due = (rows ?? []).filter(
          (r) =>
            r.reminder_sent_for === null ||
            new Date(r.reminder_sent_for as string).getTime() !==
              new Date(r.next_follow_up_at as string).getTime(),
        );
        if (due.length === 0) return Response.json({ ok: true, sent: 0 });

        const { data: subs } = await supabaseAdmin
          .from("push_subscriptions")
          .select("endpoint, p256dh, auth");

        let sent = 0;
        for (const row of due) {
          const prospect = (row.prospect ?? {}) as { name?: string; phone?: string | null };
          const name = prospect.name || "Prospect";
          const phone = (row.contact_phone as string) || prospect.phone || "";
          for (const sub of subs ?? []) {
            const res = await sendPush(sub, {
              title: "Prospect Finder — Rappel",
              body: phone ? `Appeler ${name} — ${phone}` : `Appeler ${name}`,
              url: "/interesses",
              tag: `rappel-${row.key}`,
            });
            if (res.ok) sent += 1;
            else if (res.expired)
              await supabaseAdmin.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
          }
          await supabaseAdmin
            .from("prospect_records")
            .update({ reminder_sent_for: row.next_follow_up_at })
            .eq("key", row.key);
        }

        return Response.json({ ok: true, reminders: due.length, sent });
      },
    },
  },
});
