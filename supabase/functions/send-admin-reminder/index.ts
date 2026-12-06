// Supabase Edge Function: send-admin-reminder
// Sends admin email reminders (pending rent, upcoming lease expiry, incomplete reports, missing fee, pending maintenance)
// Deploy with: supabase functions deploy send-admin-reminder
// Set secret: supabase secrets set RESEND_API_KEY=re_xxx ADMIN_ALERT_EMAIL=admin@sdconsulting.in

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: userData, error: userErr } = await supabase.auth.getUser();
    if (userErr || !userData.user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { notificationIds, recipientEmail, subject, items } = await req.json();
    const resendApiKey = Deno.env.get('RESEND_API_KEY');
    const targetEmail = recipientEmail || Deno.env.get('ADMIN_ALERT_EMAIL') || userData.user.email;

    if (!resendApiKey) {
      return new Response(
        JSON.stringify({
          sent: false,
          mode: 'not-configured',
          message:
            'RESEND_API_KEY is not configured in Supabase Secrets. Add RESEND_API_KEY to enable live email delivery.',
          targetEmail,
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const htmlList = (items || [])
      .map(
        (item: { title: string; message: string; severity: string }) =>
          `<li style="margin-bottom:8px;"><strong>[${item.severity.toUpperCase()}] ${item.title}</strong><br/>${item.message}</li>`
      )
      .join('');

    const resendRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'SD Consulting Alerts <alerts@sdconsulting.in>',
        to: [targetEmail],
        subject: subject || 'SD Consulting — Admin Property Portfolio Reminders',
        html: `<div style="font-family:sans-serif;color:#173F35;">
          <h2>SD Consulting — Portfolio Action Summary</h2>
          <ul>${htmlList}</ul>
        </div>`,
      }),
    });

    if (!resendRes.ok) {
      const errText = await resendRes.text();
      return new Response(JSON.stringify({ error: errText }), {
        status: 502,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (Array.isArray(notificationIds) && notificationIds.length > 0) {
      await supabase
        .from('notifications')
        .update({ email_sent_at: new Date().toISOString() })
        .in('id', notificationIds);
    }

    return new Response(JSON.stringify({ sent: true, targetEmail }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
