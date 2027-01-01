import { SEO_AI } from "@/lib/mrwallpaper-ai";
import type { ProItem, ProPack } from "@/lib/pro/catalog";
import { namingPrompt, readNames, type PackNames } from "@/lib/pro/naming";

const NAMES = {
  type: "object",
  properties: {
    title: { type: "string" },
    about: { type: "string" },
    designs: {
      type: "array",
      items: {
        type: "object",
        properties: { number: { type: "integer" }, name: { type: "string" } },
        required: ["number", "name"],
        additionalProperties: false,
      },
    },
  },
  required: ["title", "about", "designs"],
  additionalProperties: false,
};

const SLOW = "OpenAI took too long. Press the button once more.";
const FAILED = "OpenAI couldn’t write it this time. Press the button once more, or type it yourself.";

export type Written = { ok: true; names: PackNames } | { ok: false; message: string };

/** One request to OpenAI for a whole pack, with a small picture of each design. Saves nothing. */
export async function nameDesigns(input: {
  pack: ProPack;
  shown: Array<{ item: ProItem; picture: string }>;
  taken: string[];
}): Promise<Written> {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) return { ok: false, message: "The OpenAI key isn’t set on the site, so this has to be typed." };
  const ai = SEO_AI.admin;
  try {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      signal: AbortSignal.timeout(75_000),
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: ai.model,
        reasoning: { effort: ai.effort },
        // Thinking counts against this limit too.
        max_output_tokens: 3_000,
        store: false,
        input: [
          { role: "developer", content: [{ type: "input_text", text: namingPrompt(input.taken) }] },
          {
            role: "user",
            content: input.shown.flatMap(({ item, picture }, index) => [
              { type: "input_text", text: `Design ${index + 1}${item.from || item.named ? `, already named ${JSON.stringify(item.title)}` : ""}` },
              { type: "input_image", image_url: picture, detail: "high" },
            ]),
          },
        ],
        text: { format: { type: "json_schema", name: "pack_names", strict: true, schema: NAMES } },
      }),
    });
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 500);
      console.error("[pro] OpenAI names", response.status, detail);
      if (/insufficient_quota|billing/i.test(detail)) {
        return { ok: false, message: "Your OpenAI credit is used up. Add some on OpenAI’s billing page, or type it yourself." };
      }
      if (response.status === 401 || response.status === 403) return { ok: false, message: "OpenAI didn’t accept the site’s key, so this has to be typed for now." };
      if (response.status === 429) return { ok: false, message: "OpenAI is busy. Wait a minute, then press the button once more." };
      return { ok: false, message: FAILED };
    }
    const body = (await response.json()) as {
      output?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
      usage?: { input_tokens?: number; output_tokens?: number };
    };
    console.info("[pro] OpenAI names usage", { model: ai.model, pictures: input.shown.length, ...body.usage });
    const text = (body.output ?? [])
      .flatMap((entry) => (entry.type === "message" ? (entry.content ?? []) : []))
      .map((part) => (part.type === "output_text" ? (part.text ?? "") : ""))
      .join("");
    const names = readNames(JSON.parse(text || "{}"), input.shown.map(({ item }) => item));
    return names ? { ok: true, names } : { ok: false, message: FAILED };
  } catch (error) {
    console.error("[pro] OpenAI names", error);
    return { ok: false, message: error instanceof Error && error.name === "TimeoutError" ? SLOW : FAILED };
  }
}
