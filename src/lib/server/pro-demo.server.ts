// TEST COPY ONLY. Never ship: sample packs and made-up people, away from the real storage.
import packs from "@/lib/pro-demo-data.json";
import { EMPTY_CATALOG, type ProCatalog } from "@/lib/pro/catalog";
import type { ProBucket, StoredObject } from "@/lib/pro/store";

const catalog: ProCatalog = {
  ...EMPTY_CATALOG,
  open: true,
  joinUrl: "https://www.patreon.com/",
  campaignId: "1",
  tiers: [{ id: "10", title: "Pro", amountCents: 300 }],
  proTierIds: ["10"],
  packs,
};

type Assets = { fetch(url: string): Promise<Response> };

export function demoBucket(assets: Assets): ProBucket {
  const text = (value: string): StoredObject => ({
    etag: "demo",
    size: value.length,
    body: new Response(value).body!,
    text: async () => value,
  });
  return {
    async get(key) {
      if (key === "pro/catalog.json") return text(JSON.stringify(catalog));
      const file = /^pro\/items\/([a-z0-9]+)\/(full|preview|card)$/.exec(key);
      if (!file) return null;
      const answer = await assets.fetch(`https://assets.local/pro-samples/${file[1]}-${file[2] === "card" ? "card" : "preview"}.jpg`);
      if (!answer.ok) return null;
      const bytes = await answer.arrayBuffer();
      return { etag: "demo", size: bytes.byteLength, body: new Response(bytes).body!, text: async () => "" };
    },
    put: async () => null,
    delete: async () => undefined,
    list: async () => ({ objects: [], truncated: false }),
  };
}
