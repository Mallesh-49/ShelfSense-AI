import nodemailer from 'nodemailer';

export interface DigestAlertItem {
  name: string;
  quantity: string | number;
  unit: string;
  storageLocation: string;
  expirationDate: string;
  daysRemaining: number;
  status: 'expired' | 'urgent' | 'expiring_soon';
}

export interface EmailSendResult {
  sent: boolean;
  configured: boolean;
  reason?: string;
  preview: {
    to: string;
    subject: string;
    text: string;
    itemCount: number;
  };
}

function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function cleanEnv(name: string): string {
  const raw = process.env[name]?.replace(/[\u200B-\u200D\uFEFF]/g, '').trim() || '';
  return raw.replace(/^["']|["']$/g, '').trim();
}

export function getEmailConfigStatus() {
  const host = cleanEnv('SMTP_HOST');
  const user = cleanEnv('SMTP_USER');
  const rawPass = cleanEnv('SMTP_PASS');
  const isGmail = /(gmail|googlemail)/i.test(host);
  // Google App Passwords are 16 letters often pasted with spaces ("abcd efgh ijkl mnop")
  const pass = isGmail ? rawPass.replace(/\s+/g, '') : rawPass;
  const parsedPort = Number(cleanEnv('SMTP_PORT') || 587);
  const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 587;
  const secureEnv = cleanEnv('SMTP_SECURE').toLowerCase() === 'true';
  const secure = port === 465 ? true : port === 587 ? false : secureEnv;
  const from = cleanEnv('SMTP_FROM') || user || '';

  return {
    configured: Boolean(host && user && pass),
    isGmail,
    host,
    port,
    secure,
    user,
    pass,
    from,
    diagnostics: {
      host,
      port,
      secure,
      userHasAt: user.includes('@'),
      userHasSpaces: /\s/.test(user),
      passLength: pass.length,
    },
  };
}

export function statusBadgeLabel(item: DigestAlertItem): string {
  if (item.status === 'expired') {
    const ago = Math.abs(item.daysRemaining);
    return `Expired ${ago} day${ago === 1 ? '' : 's'} ago`;
  }
  if (item.daysRemaining === 0) return 'Expires today';
  if (item.daysRemaining === 1) return 'Expires tomorrow';
  return `${item.daysRemaining} days left`;
}

export function buildExpirationDigest(displayName: string, items: DigestAlertItem[]) {
  const expiredCount = items.filter((i) => i.status === 'expired').length;
  const urgentCount = items.filter((i) => i.status === 'urgent').length;

  let subject: string;
  if (items.length === 1) {
    const only = items[0];
    subject = `Smart Pantry AI Alert: ${only.name} — ${statusBadgeLabel(only)} (${only.expirationDate})`;
  } else {
    const subjectParts: string[] = [];
    if (expiredCount > 0) subjectParts.push(`${expiredCount} expired`);
    if (urgentCount > 0) subjectParts.push(`${urgentCount} urgent (≤ 2 days)`);
    const summaryTag = subjectParts.length > 0 ? subjectParts.join(', ') : `${items.length} expiring soon`;
    subject = `Smart Pantry AI Alert: ${summaryTag}`;
  }

  const lines = [
    `Hi ${displayName},`,
    '',
    items.length > 0
      ? `Here ${items.length === 1 ? 'is the item' : `are the ${items.length} items`} in your pantry expiring in 2 days or less (or already expired):`
      : 'Good news — none of your tracked pantry items are expiring within your alert window.',
    '',
  ];

  for (const item of items) {
    lines.push(
      `- ${item.name} (${item.quantity} ${item.unit}, ${item.storageLocation}) — Status: ${statusBadgeLabel(item)} | Expiry date: ${item.expirationDate}`,
    );
  }

  lines.push('', 'Open Smart Pantry AI to use items due first or update their status.');
  const text = lines.join('\n');

  const rowsHtml = items
    .map((item) => {
      const color = item.status === 'expired' ? '#b91c1c' : item.status === 'urgent' ? '#c2410c' : '#b45309';
      return `
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8e5;font-weight:600;color:#0f172a;">${escapeHtml(item.name)}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8e5;color:#475569;">${escapeHtml(String(item.quantity))} ${escapeHtml(item.unit)}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8e5;color:#475569;">${escapeHtml(item.storageLocation)}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8e5;color:#475569;font-family:monospace;">${escapeHtml(item.expirationDate)}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8e5;font-weight:600;color:${color};">${escapeHtml(statusBadgeLabel(item))}</td>
        </tr>
      `;
    })
    .join('');

  const html = `
    <div style="font-family:Inter,system-ui,-apple-system,sans-serif;max-width:640px;margin:0 auto;padding:24px;color:#0f172a;background:#f8faf9;">
      <div style="background:#ffffff;border:1px solid #e2e8e5;border-radius:12px;padding:24px;">
        <h2 style="margin:0 0 6px;font-size:20px;color:#065f46;">Smart Pantry AI</h2>
        <p style="margin:0 0 18px;font-size:14px;color:#475569;">
          Hi ${escapeHtml(displayName)}, ${
            items.length === 1
              ? 'an item in your pantry needs attention soon (2 days or less until expiry).'
              : 'here is the status of pantry items expiring in 2 days or less (or already expired).'
          }
        </p>
        ${
          items.length > 0
            ? `<table style="width:100%;border-collapse:collapse;font-size:13px;">
                <thead>
                  <tr style="background:#f8faf9;text-align:left;color:#64748b;">
                    <th style="padding:8px 12px;border-bottom:1px solid #e2e8e5;">Item</th>
                    <th style="padding:8px 12px;border-bottom:1px solid #e2e8e5;">Qty</th>
                    <th style="padding:8px 12px;border-bottom:1px solid #e2e8e5;">Location</th>
                    <th style="padding:8px 12px;border-bottom:1px solid #e2e8e5;">Expiry Date</th>
                    <th style="padding:8px 12px;border-bottom:1px solid #e2e8e5;">Status</th>
                  </tr>
                </thead>
                <tbody>${rowsHtml}</tbody>
              </table>`
            : `<p style="font-size:14px;color:#047857;font-weight:500;">Everything in your pantry is currently fresh.</p>`
        }
        <p style="margin:20px 0 0;font-size:12px;color:#64748b;">
          You can adjust your alert preferences or turn off automated email alerts anytime in Settings.
        </p>
      </div>
    </div>
  `;

  return { subject, text, html };
}

export async function sendExpirationDigestEmail(
  to: string,
  displayName: string,
  items: DigestAlertItem[],
): Promise<EmailSendResult> {
  const cfg = getEmailConfigStatus();
  const digest = buildExpirationDigest(displayName, items);
  const preview = {
    to,
    subject: digest.subject,
    text: digest.text,
    itemCount: items.length,
  };

  if (!cfg.configured) {
    return {
      sent: false,
      configured: false,
      reason: 'SMTP settings (SMTP_HOST, SMTP_USER, SMTP_PASS) are not configured in Settings > Secrets yet.',
      preview,
    };
  }

  const transporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    auth: {
      user: cfg.user,
      pass: cfg.pass,
    },
  });

  try {
    await transporter.sendMail({
      from: cfg.from || cfg.user,
      to,
      subject: digest.subject,
      text: digest.text,
      html: digest.html,
    });
  } catch (error) {
    const errObj = error as { code?: string; responseCode?: number; message?: string } | null;
    const isAuthError =
      errObj?.code === 'EAUTH' ||
      errObj?.responseCode === 535 ||
      Boolean(errObj?.message?.includes('Username and Password not accepted'));

    if (isAuthError) {
      const notes: string[] = [];
      notes.push(`server: ${cfg.diagnostics.host}:${cfg.diagnostics.port}`);
      if (!cfg.diagnostics.userHasAt) {
        notes.push('SMTP_USER is missing "@gmail.com" / domain');
      } else if (cfg.diagnostics.userHasSpaces) {
        notes.push('SMTP_USER contains spaces');
      }
      if (cfg.isGmail && cfg.diagnostics.passLength !== 16) {
        notes.push(`SMTP_PASS has ${cfg.diagnostics.passLength} chars after removing spaces (Google App Passwords are exactly 16 letters)`);
      } else {
        notes.push(`SMTP_PASS length: ${cfg.diagnostics.passLength} chars`);
      }

      return {
        sent: false,
        configured: true,
        reason: `SMTP login was rejected (535) [${notes.join(' · ')}]. If you just updated Settings > Secrets, make sure the App Password was generated for the exact same Gmail account as SMTP_USER (with 2-Step Verification enabled) and try again.`,
        preview,
      };
    }

    throw error;
  }

  return {
    sent: true,
    configured: true,
    preview,
  };
}

export async function sendHouseholdInviteEmail(
  to: string,
  inviterName: string,
  householdName: string,
  inviteCode: string,
): Promise<{ sent: boolean; configured: boolean; reason?: string }> {
  const cfg = getEmailConfigStatus();
  if (!cfg.configured) {
    return {
      sent: false,
      configured: false,
      reason: 'Invite saved — share the join code directly (SMTP is not configured for live emails).',
    };
  }

  const subject = `${inviterName} invited you to join ${householdName} on Smart Pantry AI`;
  const text = [
    `Hi,`,
    '',
    `${inviterName} invited you to share the pantry, shopping list, and expiration alerts for "${householdName}" on Smart Pantry AI.`,
    '',
    `Sign in with this email address (${to}) and accept the invite inside Household settings, or enter the join code:`,
    inviteCode,
  ].join('\n');

  const html = `
    <div style="font-family:Inter,system-ui,-apple-system,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#f8faf9;color:#0f172a;">
      <div style="background:#ffffff;border:1px solid #e2e8e5;border-radius:12px;padding:24px;">
        <h2 style="margin:0 0 8px;font-size:20px;color:#065f46;">Smart Pantry AI</h2>
        <p style="margin:0 0 14px;font-size:14px;color:#334155;">
          <strong>${escapeHtml(inviterName)}</strong> invited you to share the pantry, shopping list, and expiration alerts for <strong>${escapeHtml(householdName)}</strong>.
        </p>
        <div style="margin:18px 0;padding:14px 16px;border-radius:10px;background:#f8faf9;border:1px solid #e2e8e5;text-align:center;">
          <div style="font-size:11px;font-weight:600;color:#64748b;letter-spacing:0.06em;text-transform:uppercase;">Join Code</div>
          <div style="margin-top:6px;font-size:24px;font-weight:700;font-family:monospace;letter-spacing:0.18em;color:#065f46;">${escapeHtml(inviteCode)}</div>
        </div>
        <p style="margin:0;font-size:12px;color:#64748b;">
          Sign in with <strong>${escapeHtml(to)}</strong> and open <strong>Household</strong> in Smart Pantry AI to accept the invite or enter this code.
        </p>
      </div>
    </div>
  `;

  const transporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    auth: {
      user: cfg.user,
      pass: cfg.pass,
    },
  });

  await transporter.sendMail({
    from: cfg.from || cfg.user,
    to,
    subject,
    text,
    html,
  });

  return { sent: true, configured: true };
}

function getSafeAppUrl(): string | null {
  const raw = cleanEnv('APP_URL');
  if (!raw || raw === 'MY_APP_URL') return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().replace(/\/$/, '');
    }
    return null;
  } catch {
    return null;
  }
}

export function buildWelcomeEmail(displayName: string) {
  const safeName = (displayName || 'Friend').trim();
  const appUrl = getSafeAppUrl();
  const subject = `Welcome to Smart Pantry AI, ${safeName}!`;

  const lines = [
    `Hi ${safeName},`,
    '',
    'Thank you for signing up for Smart Pantry AI! We are thrilled to have you in our kitchen.',
    '',
    'Smart Pantry AI helps you save money, cut food waste, and stress less about what to cook every day. Here is what you can do right away:',
    '',
    '1. Track your pantry effortlessly — Add groceries manually, type them in plain language, scan receipts, or snap a quick photo.',
    '2. Never miss an expiry date — Get automatic email and browser push alerts whenever an item has 2 days or less left.',
    '3. Cook smart with AI — Turn ingredients expiring soon into practical home-style Indian recipes tailored to your taste and budget.',
    '4. Share and save together — Invite your household for live-synced pantries, shared shopping lists, and monthly budget reports (CSV & PDF).',
    '',
  ];
  if (appUrl) {
    lines.push(`Open your kitchen workspace: ${appUrl}`, '');
  }
  lines.push(
    'If you ever want to adjust your cuisine, grocery budget, or alert preferences, head over to Settings anytime.',
    '',
    'Happy cooking and zero waste,',
    'Smart Pantry AI',
    'Made with love by Mallesh..',
  );
  const text = lines.join('\n');

  const ctaHtml = appUrl
    ? `<div style="margin:24px 0 8px;text-align:center;">
         <a href="${escapeHtml(appUrl)}" style="display:inline-block;background:#059669;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:12px 24px;border-radius:8px;">Open Smart Pantry AI</a>
       </div>`
    : '';

  const html = `
    <div style="font-family:Inter,system-ui,-apple-system,sans-serif;max-width:600px;margin:0 auto;padding:24px;background:#f8faf9;color:#0f172a;">
      <div style="background:#ffffff;border:1px solid #e2e8e5;border-radius:14px;overflow:hidden;">
        <div style="background:#059669;padding:24px 28px;color:#ffffff;">
          <div style="font-size:12px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;opacity:0.9;">Smart Pantry AI</div>
          <h1 style="margin:8px 0 0;font-size:22px;font-weight:700;line-height:1.3;">Welcome aboard, ${escapeHtml(safeName)}!</h1>
        </div>
        <div style="padding:28px;">
          <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#1e293b;">
            Thank you for signing up for <strong>Smart Pantry AI</strong>! We&apos;re really glad to have you here.
          </p>
          <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#475569;">
            Your kitchen workspace is all set to help you stay ahead of expiry dates, save money on groceries, and turn everyday ingredients into delicious meals.
          </p>

          <div style="background:#f8faf9;border:1px solid #e2e8e5;border-radius:10px;padding:18px 20px;">
            <p style="margin:0 0 12px;font-size:12px;font-weight:700;letter-spacing:0.05em;text-transform:uppercase;color:#047857;">
              Here&apos;s what you can explore first
            </p>
            <ul style="margin:0;padding-left:18px;font-size:13.5px;line-height:1.7;color:#334155;">
              <li><strong>Track your pantry effortlessly:</strong> Add items manually, type groceries naturally, scan a receipt, or upload a photo.</li>
              <li><strong>Automatic expiry alerts:</strong> Receive email &amp; browser push reminders whenever an item is due in 2 days or less.</li>
              <li><strong>AI Recipe Studio:</strong> Discover practical Indian home recipes built around ingredients you need to use first.</li>
              <li><strong>Shared household &amp; budget insights:</strong> Invite family members, sync shopping lists live, and export monthly CSV/PDF budget summaries.</li>
            </ul>
          </div>

          ${ctaHtml}

          <p style="margin:22px 0 0;font-size:13px;line-height:1.6;color:#475569;">
            You can customize your cuisine, dietary preference, monthly budget, and notification settings anytime inside <strong>Settings</strong>.
          </p>

          <div style="margin-top:24px;padding-top:16px;border-top:1px solid #e2e8e5;font-size:13px;color:#475569;">
            <div>Happy cooking and zero waste,</div>
            <div style="margin-top:4px;font-weight:700;color:#065f46;">Smart Pantry AI</div>
            <div style="margin-top:4px;font-size:12px;color:#64748b;">Made with <span style="color:#e11d48;font-weight:600;">love</span> by <span style="color:#047857;font-weight:600;">Mallesh..</span></div>
          </div>
        </div>
      </div>
    </div>
  `;

  return { subject, text, html };
}

export async function sendWelcomeEmail(
  to: string,
  displayName: string,
): Promise<{ sent: boolean; configured: boolean; reason?: string }> {
  if (!to || !to.includes('@')) {
    return { sent: false, configured: false, reason: 'No valid email address.' };
  }

  const cfg = getEmailConfigStatus();
  if (!cfg.configured) {
    return {
      sent: false,
      configured: false,
      reason: 'SMTP settings are not configured in Settings > Secrets.',
    };
  }

  const welcome = buildWelcomeEmail(displayName);
  const transporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    auth: {
      user: cfg.user,
      pass: cfg.pass,
    },
  });

  await transporter.sendMail({
    from: cfg.from || cfg.user,
    to,
    subject: welcome.subject,
    text: welcome.text,
    html: welcome.html,
  });

  return { sent: true, configured: true };
}


