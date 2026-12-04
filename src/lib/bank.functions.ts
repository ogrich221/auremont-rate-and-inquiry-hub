import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { contactSchema, contactsSchema, ratesSchema, statsSchema } from "./bank";
import type { SiteData } from "./bank";
import type { Database } from "@/integrations/supabase/types";
export const getSiteData = createServerFn({ method: "GET" }).handler(
  async (): Promise<SiteData> => {
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
    const url = process.env["SUPABASE_URL"];
    if (!key || !url) throw new Error("Website content is unavailable.");
    const client = createClient<Database>(url, key, {
      auth: { persistSession: false },
      global: {
        fetch: (input, init) => {
          const h = new Headers(init?.headers);
          if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`)
            h.delete("Authorization");
          h.set("apikey", key);
          return fetch(input, { ...init, headers: h });
        },
      },
    });
    const { data, error } = await client.from("site_content").select("key,value");
    if (error) throw new Error("Website content could not load.");
    const rows = Object.fromEntries((data ?? []).map((r) => [r.key, r.value]));
    return {
      rates: ratesSchema.parse(rows["rates"]),
      stats: statsSchema.parse(rows["stats"]),
      contacts: contactsSchema.parse(rows["contacts"]),
    };
  },
);
export const submitContact = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => contactSchema.parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // An identical inquiry sent moments ago is acknowledged again instead of being
    // rejected, so no visitor can block another person's message.
    const { data: recent } = await supabaseAdmin
      .from("contact_submissions")
      .select("id")
      .eq("email", data.email)
      .eq("topic", data.topic)
      .eq("message", data.message)
      .gte("created_at", new Date(Date.now() - 60000).toISOString())
      .limit(1)
      .maybeSingle();
    if (recent) return { id: recent.id };
    const { data: row, error } = await supabaseAdmin
      .from("contact_submissions")
      .insert({ name: data.name, email: data.email, topic: data.topic, message: data.message })
      .select("id")
      .single();
    if (error) throw new Error("Your inquiry could not be saved. Please try again.");
    return { id: row.id };
  });
