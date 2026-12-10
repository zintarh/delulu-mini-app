import { Mailer as Resend, emailApiKey } from "@/lib/email/mailer";
import { reminderEmailHtml, reminderEmailText, type ReminderEmailData } from "./reminder-template";

const resend = new Resend(emailApiKey());

export async function sendReminderEmail(
  to: string,
  data: ReminderEmailData,
  options?: { subject?: string },
) {
  const from = process.env.RESEND_FROM_EMAIL ?? "Zinta from Delulu <onboarding@resend.dev>";
  const subject = options?.subject ?? `Zinta from Delulu: ${data.username}, your milestone is waiting`;

  const { error } = await resend.emails.send({
    from,
    to,
    subject,
    html: reminderEmailHtml(data),
    text: reminderEmailText(data),
  });

  if (error) throw error;
}
