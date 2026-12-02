import { EmailMessage } from "cloudflare:email";

const TO = "tamara@tamhauspartners.com";
const FROM = "forms@tamhaus.co";

// Field name -> the question as it reads on the page, so the email is legible.
const QUESTIONS = [
  ["name", "Name"],
  ["email", "Email"],
  ["business", "What does your business do?"],
  ["stuck", "What takes more of your week than it should?"],
  ["only", "What only works because you're the one doing it?"],
  ["tried", "What have you already tried?"],
];

const clean = (v, max = 4000) => String(v ?? "").trim().slice(0, max);

/** Strip CR/LF so a submitted value can't inject extra mail headers. */
const header = (v) => clean(v, 200).replace(/[\r\n]+/g, " ");

function buildMessage(fields, newsletter) {
  const from = header(fields.name) || "Someone";
  const replyTo = header(fields.email);
  const subject = `Tamhaus intake — ${from}`;

  const body = QUESTIONS.map(([key, label]) => {
    const answer = clean(fields[key]) || "(left blank)";
    return `${label}\n${answer}`;
  })
    .concat(`In the Deeps opt-in\n${newsletter ? "Yes" : "No"}`)
    .join("\n\n");

  const lines = [
    `From: Tamhaus site <${FROM}>`,
    `To: <${TO}>`,
    replyTo ? `Reply-To: <${replyTo}>` : null,
    `Subject: ${subject}`,
    `Message-ID: <${crypto.randomUUID()}@tamhaus.co>`,
    `Date: ${new Date().toUTCString()}`,
    `MIME-Version: 1.0`,
    `Content-Type: text/plain; charset="utf-8"`,
    ``,
    body,
    ``,
  ].filter(Boolean);

  return lines.join("\r\n");
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/submit") {
      if (request.method !== "POST") {
        return new Response("Method not allowed", { status: 405 });
      }

      let fields;
      try {
        const form = await request.formData();
        fields = Object.fromEntries(form);
      } catch {
        return Response.json({ ok: false, error: "Could not read the form." }, { status: 400 });
      }

      // Bots fill in every field they find; this one is hidden from people.
      if (clean(fields.website)) {
        return Response.json({ ok: true });
      }

      if (!clean(fields.name) || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean(fields.email))) {
        return Response.json({ ok: false, error: "Name and a valid email are required." }, { status: 400 });
      }

      try {
        await env.SEND_EMAIL.send(
          new EmailMessage(FROM, TO, buildMessage(fields, fields.newsletter))
        );
      } catch (err) {
        console.error("send failed", err?.message || err);
        return Response.json(
          { ok: false, error: "Something went wrong sending that. Email me directly instead." },
          { status: 502 }
        );
      }

      return Response.json({ ok: true });
    }

    return env.ASSETS.fetch(request);
  },
};
