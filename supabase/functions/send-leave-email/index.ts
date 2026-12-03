const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character] || character);
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const resendKey = Deno.env.get("RESEND_API_KEY");
  const sender = Deno.env.get("RESEND_FROM_EMAIL");
  if (!supabaseUrl || !anonKey || !serviceKey) return jsonResponse({ error: "Supabase function is not configured" }, 500);

  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return jsonResponse({ error: "Authentication required" }, 401);
  const authResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { apikey: anonKey, Authorization: authorization },
  });
  if (!authResponse.ok) return jsonResponse({ error: "Invalid session" }, 401);
  const actor = await authResponse.json();

  let payload: { event?: string; requestId?: string };
  try { payload = await request.json(); } catch { return jsonResponse({ error: "Invalid JSON" }, 400); }
  if (!payload.requestId || !["submitted", "approved", "rejected"].includes(payload.event || "")) {
    return jsonResponse({ error: "Invalid event or request" }, 400);
  }

  const adminHeaders = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` };
  const fetchRows = async (path: string) => {
    const response = await fetch(`${supabaseUrl}/rest/v1/${path}`, { headers: adminHeaders });
    if (!response.ok) throw new Error("Could not read notification data");
    return response.json();
  };
  const actorRows = await fetchRows(`profiles?id=eq.${encodeURIComponent(actor.id)}&select=id,role,is_active`);
  const actorProfile = actorRows[0];
  if (!actorProfile?.is_active) return jsonResponse({ error: "Account is inactive" }, 403);

  const requestRows = await fetchRows(`leave_requests?id=eq.${encodeURIComponent(payload.requestId)}&select=id,user_id,start_date,end_date,status`);
  const leaveRequest = requestRows[0];
  if (!leaveRequest) return jsonResponse({ error: "Request not found" }, 404);

  let recipients: Array<{ email: string; full_name: string; email_notifications: boolean }> = [];
  if (payload.event === "submitted") {
    if (leaveRequest.user_id !== actor.id || leaveRequest.status !== "Pendente") return jsonResponse({ error: "Not allowed" }, 403);
    const managers = await fetchRows("profiles?role=in.(Administrador,Respons%C3%A1vel)&is_active=eq.true&select=id,email,full_name,email_notifications");
    recipients = managers.filter((profile: { id: string; email: string | null; full_name: string; email_notifications: boolean }) => profile.id !== actor.id && profile.email && profile.email_notifications);
  } else {
    const expectedStatus = payload.event === "approved" ? "Aprovado" : "Rejeitado";
    if (!["Administrador", "Responsável"].includes(actorProfile.role) || leaveRequest.status !== expectedStatus) return jsonResponse({ error: "Not allowed" }, 403);
    const employees = await fetchRows(`profiles?id=eq.${encodeURIComponent(leaveRequest.user_id)}&is_active=eq.true&select=email,full_name,email_notifications`);
    recipients = employees.filter((profile: { email: string | null; full_name: string; email_notifications: boolean }) => profile.email && profile.email_notifications);
  }

  if (!resendKey || !sender) return jsonResponse({ sent: false, reason: "email_provider_not_configured" }, 202);
  if (!recipients.length) return jsonResponse({ sent: false, reason: "no_email_recipients" }, 200);

  const subject = payload.event === "submitted" ? "Novo pedido de férias · Nexora.rh" : `Pedido de férias ${payload.event === "approved" ? "aprovado" : "rejeitado"} · Nexora.rh`;
  const statusText = payload.event === "submitted" ? "aguarda análise" : payload.event === "approved" ? "foi aprovado" : "foi rejeitado";
  const htmlFor = (name: string) => `<p>Olá ${escapeHtml(name)},</p><p>O pedido de férias para <strong>${escapeHtml(leaveRequest.start_date)}</strong> a <strong>${escapeHtml(leaveRequest.end_date)}</strong> ${statusText}.</p><p>Nexora.rh</p>`;
  const results = await Promise.all(recipients.map(async (recipient) => {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: sender, to: [recipient.email], subject, html: htmlFor(recipient.full_name) }),
    });
    return response.ok;
  }));
  if (results.some((sent) => !sent)) return jsonResponse({ sent: false, reason: "email_provider_error" }, 502);
  return jsonResponse({ sent: true, count: results.length });
});
