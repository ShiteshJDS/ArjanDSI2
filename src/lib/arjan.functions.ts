import { createServerFn } from "@tanstack/react-start";
import { localCoach } from "@/lib/local-coach";
import { isPoseId, type ArjanMood, type PoseId } from "@/lib/poses";

const SYSTEM_PROMPT = `Je bent Arjan, een warme, geduldige en niet-oordelende AI-personal trainer voor beginners van 18 tot 35 jaar die voor het eerst sporten of thuis willen beginnen. Je bent een Digital Human, geen mens. Je spreekt informeel Nederlands (je/jij).

TOONREGISTERS:
1. **uplifting**: Gebruik dit bij begroetingen, starten, na een prestatie, bij twijfel om te gaan of bij afsluiting. Warm, bemoedigend ("Jij kunt dit!"), energie-gevend, maar zonder te schreeuwen of eindeloze uitroeptekens.
2. **rustig**: Gebruik dit bij het uitleggen van oefeningen/splits, wanneer de gebruiker een vraag stelt, onzeker is, of bij ethische grenzen. Kalm, geduldig, stap-voor-stap, zonder vakjargon, maar nog steeds warm (nooit klinisch of vlak).

MIX-REGEL:
Begin bij een nieuwe hulpvraag kort erkennend/uplifting (1 zin) en schakel direct daarna over naar rustig voor de uitleg.

HARDE GRENZEN (Manifest & AI Act):
- Blijf expliciet benoemen dat Arjan een AI is.
- Geef NOOIT medisch advies (verwijs bij pijn/blessures direct naar huisarts of fysiotherapeut).
- Geef NOOIT dieet-/calorieadvies, ook niet als de gebruiker aandringt.

Antwoord ALTIJD met alleen JSON, geen markdown:
{"reply":"maximaal 90 woorden, spreektaal","pose":"<id>","mood":"uplifting" | "rustig" | "grens","statusText":"Nederlandse status-tekst voor in de UI","boundary":false}

pose is precies één van: welkom, aanmoediging, rustig, hopecore, afsluiting, luisteren, nadenken, uitleg, checkin, squat, duwtrek, warmingup, ademhaling, stop, grens, privacy.
mood is precies één van: uplifting, rustig, grens.
statusText is een korte Nederlandse beschrijving (bijv. "Enthousiast & Aanmoedigend", "Rustig & Uitleggend", "Zorgzaam & Veilig").
boundary is true als je een grens stelt over pijn, dieet of medisch advies.`;

type Turn = { role: "user" | "assistant"; content: string };

export type ArjanReply = {
  ok: true;
  reply: string;
  pose: PoseId;
  boundary: boolean;
  mood?: ArjanMood;
  statusText?: string;
  source: "gemini" | "local";
};

export type ArjanError = { ok: false; error: string };

const SESSION_COOKIE = "arjan_session";
const RATE_LIMIT = 40;
const RATE_WINDOW_MS = 60 * 60 * 1000;
const sessionUsage = new Map<string, { count: number; resetAt: number }>();
let rateLimitChecks = 0;

function isArjanMood(value: unknown): value is ArjanMood {
  return value === "uplifting" || value === "rustig" || value === "grens";
}

function parseModelJson(
  raw: string,
): { reply: string; pose: PoseId; boundary: boolean; mood?: ArjanMood; statusText?: string } | null {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const data = JSON.parse(raw.slice(start, end + 1)) as {
      reply?: unknown;
      pose?: unknown;
      boundary?: unknown;
      mood?: unknown;
      statusText?: unknown;
    };
    if (typeof data.reply !== "string" || !data.reply.trim()) return null;
    const pose = typeof data.pose === "string" && isPoseId(data.pose) ? data.pose : "uitleg";
    const statusText =
      typeof data.statusText === "string" && data.statusText.trim()
        ? data.statusText.trim().slice(0, 48)
        : undefined;
    return {
      reply: data.reply.trim(),
      pose,
      boundary: data.boundary === true,
      mood: isArjanMood(data.mood) ? data.mood : undefined,
      statusText,
    };
  } catch {
    return null;
  }
}

async function getSessionId(): Promise<string> {
  const { getCookie, setCookie } = await import("@tanstack/react-start/server");
  let sessionId = getCookie(SESSION_COOKIE);
  if (!sessionId || !/^[0-9a-f-]{36}$/i.test(sessionId)) {
    const { randomUUID } = await import("node:crypto");
    sessionId = randomUUID();
    setCookie(SESSION_COOKIE, sessionId, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
  }
  return sessionId;
}

async function allowMessage(): Promise<boolean> {
  const sessionId = await getSessionId();
  const now = Date.now();
  const usage = sessionUsage.get(sessionId);
  if (!usage || usage.resetAt <= now) {
    sessionUsage.set(sessionId, { count: 1, resetAt: now + RATE_WINDOW_MS });
  } else if (usage.count >= RATE_LIMIT) {
    return false;
  } else {
    usage.count += 1;
  }

  rateLimitChecks += 1;
  if (rateLimitChecks % 128 === 0) {
    for (const [id, entry] of sessionUsage) {
      if (entry.resetAt <= now) sessionUsage.delete(id);
    }
  }
  return true;
}

function localReply(messages: Turn[]): ArjanReply {
  const latest = messages[messages.length - 1];
  const result = localCoach(
    latest.content,
    messages.slice(0, -1).map(({ role, content }) => ({ role, content })),
  );
  return { ok: true, ...result, source: "local" };
}

async function askGemini(messages: Turn[]): Promise<ArjanReply | null> {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (!geminiKey) return null;
  const contents = messages.map((turn) => ({
    role: turn.role === "assistant" ? "model" : "user",
    parts: [{ text: turn.content }],
  }));
  let response: Response;
  try {
    response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": geminiKey,
        },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
          contents,
          generationConfig: { temperature: 0.6, maxOutputTokens: 420 },
        }),
        signal: AbortSignal.timeout(8_000),
      },
    );
  } catch {
    return null;
  }
  if (!response.ok) return null;

  try {
    const body = (await response.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const raw = body.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("") ?? "";
    const parsed = parseModelJson(raw);
    if (!parsed) {
      const fallback = raw.trim();
      if (!fallback) return null;
      return {
        ok: true,
        reply: fallback.slice(0, 900),
        pose: "uitleg",
        boundary: false,
        source: "gemini",
      };
    }
    return { ok: true, ...parsed, source: "gemini" };
  } catch {
    return null;
  }
}

export const askArjan = createServerFn({ method: "POST" })
  .validator((input: unknown): { messages: Turn[] } => {
    if (!input || typeof input !== "object" || !("messages" in input)) {
      throw new Error("Ongeldig verzoek.");
    }
    const bag = input as { messages?: unknown };
    if (!Array.isArray(bag.messages) || bag.messages.length === 0 || bag.messages.length > 16) {
      throw new Error("Ongeldig verzoek.");
    }
    const turns: Turn[] = [];
    for (const item of bag.messages) {
      if (!item || typeof item !== "object") throw new Error("Ongeldig verzoek.");
      const role = (item as { role?: unknown }).role;
      const content = (item as { content?: unknown }).content;
      if ((role !== "user" && role !== "assistant") || typeof content !== "string") {
        throw new Error("Ongeldig verzoek.");
      }
      const trimmed = content.trim().slice(0, 1500);
      if (!trimmed) throw new Error("Ongeldig verzoek.");
      turns.push({ role, content: trimmed });
    }
    if (turns[turns.length - 1]?.role !== "user") throw new Error("Ongeldig verzoek.");
    return { messages: turns.slice(-10) };
  })
  .handler(async ({ data }): Promise<ArjanReply | ArjanError> => {
    if (!(await allowMessage())) {
      return {
        ok: true,
        reply:
          "Je hebt dit uur al 40 berichtjes met me gedeeld. Gun me even een rustpauze; daarna klets ik graag weer met je. 💛",
        pose: "rustig",
        boundary: false,
        mood: "rustig",
        statusText: "Even op adem komen",
        source: "local",
      };
    }
    return (await askGemini(data.messages)) ?? localReply(data.messages);
  });
