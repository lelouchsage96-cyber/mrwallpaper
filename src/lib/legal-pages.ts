import { t } from "@/lib/i18n/en";
import { communityGuidelines } from "@/lib/legal-guidelines";
import { copyrightPolicy, termsOfService } from "@/lib/legal-terms";
import { privacyPolicy } from "@/lib/legal-privacy";

/** Text may hold links written as [words](/path). See `components/linked-text.tsx`. */
export type LegalSection = {
  title: string;
  body?: string[];
  /** Short points under the text. `label` is shown in bold in front. */
  points?: Array<{ label?: string; text: string }>;
  after?: string;
};

export type LegalText = {
  /** One plain sentence: shown under the title and used by search engines. */
  description: string;
  updated: string;
  sections: LegalSection[];
};

export type LegalPage = LegalText & { title: string; eyebrow: string };

/** Loaded on demand by /legal/$slug so the policy text is not in the main bundle. */
export const LEGAL_PAGES: Record<string, LegalPage> = {
  privacy: { title: t.profile.privacy, eyebrow: "Privacy", ...privacyPolicy },
  terms: { title: "Terms of Service", eyebrow: "Terms", ...termsOfService },
  copyright: { title: t.profile.copyright, eyebrow: "Copyright", ...copyrightPolicy },
  guidelines: { title: t.profile.guidelines, eyebrow: "Guidelines", ...communityGuidelines },
};
