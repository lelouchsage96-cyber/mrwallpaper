import { t } from "@/lib/i18n/en";
import { copyrightPolicy, termsOfService } from "@/lib/legal-terms";
import { privacyPolicy } from "@/lib/legal-privacy";

export type LegalPage = { title: string; body: string[]; eyebrow: string };

/** Loaded on demand by /legal/$slug so the policy text is not in the main bundle. */
export const LEGAL_PAGES: Record<string, LegalPage> = {
  privacy: { title: t.profile.privacy, body: privacyPolicy, eyebrow: "Privacy" },
  terms: { title: t.profile.terms, body: termsOfService, eyebrow: "Terms" },
  copyright: { title: t.profile.copyright, body: copyrightPolicy, eyebrow: "Copyright" },
  guidelines: {
    title: t.profile.guidelines,
    eyebrow: "Guidelines",
    body: [
      "Submit only a wallpaper you created or an image you have permission to share and distribute. Do not submit stolen, infringing, malicious, deceptive, hateful, or unlawful content.",
      "Every community submission is private while pending and is reviewed manually by MrWallpaper before publication. Approval is not guaranteed.",
      "Approved community wallpapers are published as free downloads. Submission does not create a paid creator account, premium listing, revenue share, or right to compensation.",
      "OpenAI metadata generation is optional. Review the generated title, description, tags, alt text, primary keyword, and category before submitting because AI suggestions can be inaccurate.",
      "Metadata must accurately describe the wallpaper and must not be used for spam, impersonation, misleading search manipulation, or false claims of ownership.",
      "MrWallpaper may reject or remove submissions for duplication, low quality, inaccurate metadata, rights concerns, safety issues, or other reasonable catalog and service needs.",
      "Accounts that repeatedly violate these guidelines may lose submission access or be suspended.",
    ],
  },
};
