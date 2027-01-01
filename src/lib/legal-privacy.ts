import type { LegalText } from "@/lib/legal-pages";

/**
 * Every line here describes what the code does. When a feature starts to store,
 * send or delete something new, change this page in the same update.
 */
export const privacyPolicy: LegalText = {
  description: "What MrWallpaper keeps about you, why, who else handles it, and how to delete it.",
  updated: "January 1, 2027",
  sections: [
    {
      title: "The short version",
      points: [
        { text: "You can browse, download and make wallpapers without an account." },
        { text: "We do not sell or rent your personal information, and the site does not show ads today." },
        { text: "We use Google Analytics and a small counter of our own to see what people use." },
        { text: "You can delete your account yourself from your [Profile](/app/profile)." },
      ],
    },
    {
      title: "If you make an account",
      body: [
        "You can sign in with Google, with a 6-digit code we email you, or with an email and password. We keep your name, your email address and, if you use Google, your profile picture and the technical keys that make Google sign-in work. Google never gives us your Google password. If you choose a password here, we store it scrambled, not as you typed it.",
        "Each time you sign in, we also save your IP address and the type of browser and device you used, together with that sign-in.",
        "While you use your account, we keep your favorites and boards, the categories you follow, your downloads, your notifications, any wallpapers you report, and any you submit. A board is private until you share it. After that, anyone with its link can see it.",
      ],
    },
    {
      title: "If you use the site without an account",
      points: [
        {
          label: "Downloads",
          text: "Guests can download 3 items a day. To count them, your browser keeps a random ID, and we keep a record of what that ID downloaded. With an account, your download history does the counting.",
        },
        {
          label: "Requests and feedback",
          text: "When you send us a [message](/request), we keep what you wrote and your email address if you add one. To stop spam, we also keep a scrambled code made from your account or your IP address, not the IP address itself.",
        },
        {
          label: "Sign-in codes",
          text: "When you ask for a code, we count requests for a day using scrambled codes made from your email address and IP address.",
        },
      ],
    },
    {
      title: "If you use MrWallpaper Pro",
      body: [
        "[MrWallpaper Pro](/pro) is paid on Patreon, so we never see your card or bank details. When you connect your account, Patreon tells us your Patreon ID and whether you are a member of our page. We do not ask Patreon for your email address or your other memberships. If you join on Patreon but never connect, this site keeps no record of you as a member.",
      ],
      points: [
        {
          label: "What we keep",
          text: "your Patreon ID and your membership’s number there, whether it is active, cancelled or has a failed payment, the day your paid time ends, and when you connected and when Patreon last confirmed it.",
        },
        { label: "How it stays right", text: "Patreon tells us when your membership changes, and we compare it with Patreon’s list about once a day." },
        { label: "Pro without paying", text: "if we give you Pro for free, or you have it because you help run the site, we keep a note of that instead." },
        {
          label: "What you do with it",
          text: "saving an early access or Pro wallpaper to your device is not added to your download history. The ones you put on a board are kept with your account, and only you see them there, even on a board you share.",
        },
      ],
      after:
        "Disconnect on the Pro page to remove your Patreon details here. That does not cancel your membership, which you do on Patreon. One Patreon account opens Pro on one MrWallpaper account. If you connect it to another, it moves there.",
    },
    {
      title: "Things that stay on your device",
      points: [
        {
          label: "Make your own",
          text: "A photo you add in the [maker](/create) is not uploaded. If you share a design, its link holds the words and look you chose, but not your photo.",
        },
        { label: "The quiz", text: "Your score and winning streak are saved only in your browser." },
        {
          label: "Your preferences",
          text: "Recent searches, recently viewed items and your light or dark theme are saved in your browser. So are the categories you pick, which are also saved to your account if you are signed in, and a note that you have Pro or when we last checked.",
        },
        {
          label: "Offline copies",
          text: "Your browser keeps copies of pages you opened recently, so they load faster and some work offline. If you share a device, clear them as described under “Your choices”.",
        },
      ],
    },
    {
      title: "How we count visits",
      body: [
        "Our own counter saves things like visits, searches, downloads, favorites, shares and clicks to our shop. Each entry has the page, the time, your screen size and type of device, the site you came from, and random IDs for your browser and visit. It holds no name, email or IP address.",
        "We also use Google Analytics. It loads from Google on every page, can set its own cookies, and tells Google the full address of the pages you open, what you search for here and what you download. Google handles that information under [its own privacy policy](https://policies.google.com/privacy).",
        "If your browser sends a “Do Not Track” signal, we stop our own counter and the events we send to Google Analytics. Google’s script still loads.",
      ],
    },
    {
      title: "If you submit a wallpaper",
      body: [
        "We keep the image, the smaller versions we make from it, the details you fill in, and your confirmation that you have the right to share it. It stays private until we approve it. Then the image and its details are public.",
        "Photos can carry hidden details, such as where they were taken. Remove those before you upload, because we may publish the file as you sent it.",
        "“Generate metadata with OpenAI” is optional. Only if you press it, a smaller copy of your image and the details you have filled in go to OpenAI.",
      ],
    },
    {
      title: "Who helps us run the site",
      body: ["These companies handle information for us, under their own privacy terms:"],
      points: [
        { label: "Cloudflare", text: "runs the site, stores the images and the Pro records, and keeps technical logs of visits, which can include IP addresses." },
        { label: "Neon", text: "holds our database, including accounts." },
        { label: "Google", text: "provides Google sign-in, Google Analytics and the fonts our pages load." },
        { label: "Resend", text: "sends our sign-in codes, password resets and account deletion emails." },
        { label: "Patreon", text: "takes the payments for MrWallpaper Pro and tells us who is a member, only if you join and connect." },
        { label: "OpenAI", text: "suggests titles and tags, only when someone submitting a wallpaper asks for it." },
      ],
      after:
        "Our tip page is on Ko-fi and our shop is on Fourthwall. If you use them, you deal with those sites and their own privacy terms apply. We may also share information when the law requires it, to protect people or the service, or to look into abuse.",
    },
    {
      title: "Cookies",
      body: [
        "We use cookies to keep you signed in. Google Analytics can set cookies to tell visits apart. The other things listed above use your browser’s own storage. You can clear or block all of these in your browser, but signing in needs cookies.",
      ],
    },
    {
      title: "How long we keep things",
      body: [
        "We keep account information while you have the account, and your Patreon details until you disconnect or delete the account. Sign-in records, guest download records, messages and our visit counts are not removed on a fixed date today. We use them to run, protect and improve the site. What is saved in your browser stays there until you clear it.",
      ],
    },
    {
      title: "Deleting your account",
      body: ["Open your [Profile](/app/profile), tap Delete account and confirm. We email you a link that works for 24 hours. Open it in the same browser where you are signed in, and the account is deleted for good."],
      points: [
        { label: "Deleted", text: "your account and sign-ins, profile, favorites, boards, followed categories, download history, notifications, reports, your Pro record and the link to your Patreon account. Your Patreon membership itself goes on until you cancel it there." },
        { label: "Kept", text: "wallpapers you submitted, no longer linked to you. Ones still waiting for review are rejected." },
        { label: "Also kept", text: "messages you sent through the request form. Ask us if you want those removed." },
      ],
    },
    {
      title: "Your choices",
      points: [
        { text: "Clear this site’s data in your browser settings to remove everything saved on your device." },
        { text: "Uninstall the web app at any time." },
        { text: "[Contact us](/contact) to ask what we hold about you, or to have something corrected or removed. We may need to check that the information is yours." },
      ],
    },
    {
      title: "Children",
      body: [
        "MrWallpaper is not intended to knowingly collect personal information from children in violation of applicable law. If you believe a child has given us personal information, contact us so we can look into it.",
      ],
    },
    {
      title: "Security",
      body: [
        "Connections to the site are encrypted, passwords and sign-in codes are stored scrambled, and new password accounts confirm their email first. No online service can promise complete security.",
      ],
    },
    {
      title: "Changes to this page",
      body: ["When the site or the law changes, we may update this page. The date at the top shows the latest version."],
    },
  ],
};
