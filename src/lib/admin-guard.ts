// Administrator identity is decided by the protected database records for the
// signed-in account id, never by the email address a session presents.
type GuardContext = { supabase: any; userId: string };

export async function isVerifiedAdministrator(context: GuardContext): Promise<boolean> {
  try {
    if (!context?.userId || typeof context.supabase?.from !== "function") return false;
    const [primary, role] = await Promise.all([
      context.supabase
        .from("primary_administrator")
        .select("user_id")
        .eq("user_id", context.userId)
        .maybeSingle(),
      context.supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", context.userId)
        .eq("role", "admin")
        .maybeSingle(),
    ]);
    if (primary?.error || role?.error) return false;
    return primary?.data?.user_id === context.userId && role?.data?.role === "admin";
  } catch {
    return false;
  }
}

export function sessionEmail(claims: Record<string, unknown> | undefined): string {
  return String(claims?.["email"] ?? "").toLowerCase().trim();
}
