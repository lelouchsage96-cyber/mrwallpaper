import type { LegalText } from "@/lib/legal-pages";

export const termsOfService: LegalText = {
  description: "The rules for using MrWallpaper, what you may do with downloads, and what happens when you submit a wallpaper.",
  updated: "January 1, 2027",
  sections: [
    {
      title: "Using the site",
      body: [
        "These Terms of Service cover MrWallpaper at mrwallpaper.org, including the web app you can install. By using the service, you agree to these terms. If you do not agree, do not use the service.",
      ],
    },
    {
      title: "What we offer",
      body: [
        "MrWallpaper offers free wallpapers, profile pictures (PFPs) and TikTok banners, a maker for your own designs, a guessing quiz, boards for saving things, and a way to request or submit wallpapers. We may add, change or remove features over time.",
      ],
    },
    {
      title: "Accounts",
      body: [
        "You can browse, use the maker and download up to 3 items a day without an account. A free account can download 10 different items a day, and saving to boards, notifications, reporting and submitting need one too. MrWallpaper Pro has no daily limit.",
        "Keep your account information accurate, and keep your password and sign-in codes to yourself. You can delete your account from your [Profile](/app/profile). The [Privacy Policy](/legal/privacy) says what is removed.",
      ],
    },
    {
      title: "MrWallpaper Pro",
      body: [
        "[MrWallpaper Pro](/pro) is an optional paid membership. You join and pay on Patreon, under Patreon’s own terms, and you change or cancel it there. It renews each month at the price shown on Patreon until you cancel. Patreon may add tax, depending on where you live. Refunds are handled through Patreon.",
      ],
      points: [
        { label: "What you get", text: "every Pro pack while you are a member, new free wallpapers a few days before they open to everyone, and no daily limit on downloads." },
        { label: "Opening it here", text: "connect your Patreon account once on the Pro page. It opens Pro on one MrWallpaper account at a time." },
        { label: "If you cancel", text: "Pro stays open until the end of the time you paid for." },
        { label: "If a payment fails or is refunded", text: "Pro closes, and opens again once Patreon tells us you are paid up." },
        { label: "When Pro ends", text: "early access and Pro wallpapers lock again, also on your boards. Files you saved before that are still yours to use under the next section." },
      ],
      after:
        "We may add packs and designs or take them out, and one of our own designs may move between the free gallery and Pro. Pro that we give for free, or that comes with helping to run the site, can end at any time. The free gallery and the weekly free Pro design don’t need a membership.",
    },
    {
      title: "What you may do with downloads",
      body: [
        "Images here may belong to MrWallpaper, community contributors or other rights holders. Unless a specific image says otherwise, downloads, Pro designs included, are for your own personal use: wallpapers on your devices, and PFPs and banners on your own profiles.",
        "Downloading does not make you the owner. Do not resell, redistribute, sublicense or re-upload our images as a collection, claim you made them, or use them commercially. Please do not pass on early access or Pro files, or remove the mark from a preview.",
      ],
    },
    {
      title: "Designs you make",
      body: [
        "You are responsible for the photos and words you put in the [maker](/create), so use only what you have the right to use. Anyone who has the link to a design you share can open it.",
      ],
    },
    {
      title: "Submitting a wallpaper",
      body: [
        "Signed-in users may submit wallpapers for review. By submitting, you confirm that you created the image or have the rights and permissions needed for MrWallpaper to store, review, display, reproduce and distribute it as a free download. You keep any ownership you already have. Submitting does not transfer copyright to MrWallpaper.",
        "You grant MrWallpaper a non-exclusive, worldwide, royalty-free license to host, store, process, resize, create previews and thumbnails from, display, promote and distribute the submitted content through MrWallpaper for as long as it remains part of the service. You may contact us to request removal, subject to reasonable technical, legal and backup-retention requirements.",
        "Nothing is published automatically. We may approve, reject, edit the details of, or remove a submission because of quality, duplication, safety, rights concerns, wrong details or the needs of the service. Submitting does not guarantee publication, credit, payment or continued availability. The [Community Guidelines](/legal/guidelines) also apply.",
      ],
    },
    {
      title: "AI suggestions",
      body: [
        "When you submit a wallpaper, you can ask OpenAI for a suggested title, description, tags, alt text, keyword and category. Suggestions can be wrong, so check them before you submit.",
      ],
    },
    {
      title: "What is not allowed",
      body: [
        "Do not interfere with the service, try to get into accounts or systems that are not yours, get around limits or security, abuse automated tools, upload harmful files, submit content you have no right to share, or use MrWallpaper in a way that breaks the law or other people’s rights.",
      ],
    },
    {
      title: "Copyright complaints",
      body: ["If something here uses your work without permission, follow the steps in our [Copyright Policy](/legal/copyright). We may remove or restrict content while we review a complaint."],
    },
    {
      title: "Other sites",
      body: [
        "We rely on other companies for hosting, storage, sign-in, email, analytics and optional AI suggestions. The [Privacy Policy](/legal/privacy) lists them. Our shop on Fourthwall and tip page on Ko-fi are separate sites, and their own terms cover anything you buy or give there.",
      ],
    },
    {
      title: "Availability",
      body: [
        "We aim to keep MrWallpaper available and reliable, but we do not guarantee uninterrupted, error-free or permanent access. An installed web app or a saved page can sometimes be older than the live site.",
      ],
    },
    {
      title: "Suspension",
      body: [
        "We may restrict or end access when reasonably necessary to protect the service or its users, respond to legal requirements, deal with security or copyright risks, or stop abuse or breaches of these terms.",
      ],
    },
    {
      title: "Disclaimers",
      body: [
        "MrWallpaper is provided on an “as is” and “as available” basis to the extent permitted by law. We do not guarantee that every image suits every device, purpose or jurisdiction, or that all recommendations, AI-generated details and content will always be complete or error-free.",
      ],
    },
    {
      title: "Limitation of liability",
      body: [
        "To the maximum extent permitted by applicable law, MrWallpaper and its operators will not be liable for indirect, incidental, special, consequential or punitive damages arising from use of or inability to use the service. Nothing in these terms excludes liability that cannot legally be excluded.",
      ],
    },
    {
      title: "Changes to these terms",
      body: [
        "We may update these terms as the service changes. Continued use of MrWallpaper after updated terms are posted means you accept them to the extent permitted by law.",
      ],
    },
  ],
};

export const copyrightPolicy: LegalText = {
  description: "How to tell MrWallpaper that an image uses your work without permission, and what happens next.",
  updated: "January 1, 2027",
  sections: [
    {
      title: "Is something here yours?",
      body: ["If an image on MrWallpaper uses your work without your permission, tell us so we can look into it. You do not need an account."],
      points: [
        { label: "Send a message on the site", text: "open the [request form](/request), pick Feedback, and add your email so we can reply. It takes one link per message." },
        { label: "Message us on Instagram", text: "the link is on our [Contact](/contact) page. Use this if you have more to send." },
      ],
      after:
        "If you are signed in, you can also use Report on a wallpaper’s page and choose Copyright. That flags the wallpaper for us, but it has no room for details, so please send a message as well. Early access and Pro pages have no Report button, so use a message for those.",
    },
    {
      title: "What to include",
      points: [
        { text: "The address of the page on mrwallpaper.org, or enough to help us find the image." },
        { text: "What your original work is and where we can see it." },
        { text: "Your name and how to reach you." },
        { text: "That you own the work or are allowed to act for the owner." },
        { text: "That you believe in good faith the use is not allowed by the owner, the owner’s agent or the law." },
        { text: "That what you are telling us is accurate." },
      ],
      after: "Signing the message with your full name helps us check and process it.",
    },
    {
      title: "What we do with it",
      body: [
        "We may remove or restrict the image while we review the complaint, and we may ask you for more information. Accounts that repeatedly submit other people’s work may lose access.",
        "Knowingly making a false claim can have legal consequences.",
      ],
    },
    {
      title: "How images get here",
      body: [
        "MrWallpaper uploads and manages its own catalog. Wallpapers from the community are checked by hand first, and the person submitting confirms that they made the image or have permission to share it. Our approval does not guarantee that nobody else has rights in an image, which is why we want to hear from you.",
        "This page explains our process and is not legal advice.",
      ],
    },
  ],
};
