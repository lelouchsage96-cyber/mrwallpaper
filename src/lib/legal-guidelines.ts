import type { LegalText } from "@/lib/legal-pages";

export const communityGuidelines: LegalText = {
  description: "What you can submit and share on MrWallpaper, how review works, and what gets removed.",
  updated: "December 28, 2026",
  sections: [
    {
      title: "Submit your own work",
      body: [
        "[Submit](/submit) only a wallpaper you created, or an image you have permission to share and distribute. Finding a picture online, or changing someone else’s, does not give you that permission.",
      ],
    },
    {
      title: "What we do not accept",
      points: [
        { text: "Stolen work, or images that break someone’s copyright or other rights." },
        { text: "Hateful, unlawful or deceptive content." },
        { text: "Harmful files." },
        { text: "Images that pretend to come from another person or brand." },
        { text: "Copies of wallpapers we already have." },
      ],
    },
    {
      title: "Describe it honestly",
      body: [
        "The title, description, tags and category should match what is in the picture. Do not use them for spam, misleading search words or false claims that you made it.",
        "You can ask OpenAI to suggest these details. It is optional, and there is a daily limit. Suggestions can be wrong, so read them before you submit.",
      ],
    },
    {
      title: "How review works",
      points: [
        { text: "Every submission stays private until we have looked at it by hand." },
        { text: "Approval is not guaranteed. We may turn down an image for its quality, wrong details, rights or safety, or because it does not fit the catalog." },
        { text: "Approved wallpapers are free for everyone to download. Submitting does not earn money, a paid creator account or a share of revenue." },
        { text: "We may remove a wallpaper later if a problem comes up." },
      ],
    },
    {
      title: "Boards, requests and feedback",
      body: [
        "The same rules apply to the name of a board you share and to messages you send us. [Requests](/request) are welcome, but we cannot promise to make every one.",
      ],
    },
    {
      title: "See something wrong?",
      body: [
        "Sign in and use Report on the wallpaper’s page, or [contact us](/contact). If it is your work, follow the [Copyright Policy](/legal/copyright).",
      ],
    },
    {
      title: "If the rules are broken",
      body: ["We may remove the content. Accounts that repeatedly break these guidelines may lose the ability to submit or be suspended."],
    },
  ],
};
