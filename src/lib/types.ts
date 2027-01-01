import type { CategoryStat } from "@/lib/home-discovery";
import type { DeviceType } from "@/lib/device";
import type { AdNetworkConfig, AdNetworkId } from "@/lib/ads";

export type AccessType = "free" | "premium";
export type { DeviceType };

export type WallpaperCard = {
  id: string;
  slug: string;
  title: string;
  categoryId: string;
  categoryName: string;
  categorySlug: string;
  accessType: AccessType;
  thumbnailUrl: string;
  downloadCount: number;
  favoriteCount: number;
  isFavorite: boolean;
  isLive: boolean;
  deviceType: DeviceType;
  width: number;
  height: number;
  altText: string;
  /** Only ever set in a Pro member's own browser: early access, or a design of a pack. */
  mine?: "early" | "pro";
};

export type WallpaperDetail = WallpaperCard & {
  description: string;
  previewUrl: string;
  previewWidth: number;
  previewHeight: number;
  fileSizeBytes: number;
  format: string;
  tags: string[];
  videoUrl: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  primaryKeyword: string | null;
  canonicalPath: string | null;
  robots: string;
  /** ISO timestamp, or null for wallpapers that were never published. */
  publishedAt: string | null;
};

export type AppNotification = {
  id: string;
  kind: string;
  title: string;
  body: string;
  href: string | null;
  wallpaperId: string | null;
  thumbnailUrl: string | null;
  read: boolean;
  createdAt: string;
};

export type Category = {
  id: string;
  slug: string;
  name: string;
  description: string;
  coverUrl: string | null;
  sortOrder: number;
  isFeatured: boolean;
  intro: string;
  seoTitle: string | null;
  seoDescription: string | null;
  canonicalPath: string | null;
  robots: string;
};

export type CreatorCard = {
  slug: string;
  displayName: string;
  bio: string;
  coverUrl: string;
  pieceCount: number;
};

export type FeatureFlags = {
  creator_marketplace_enabled: boolean;
  premium_enabled: boolean;
  notifications_enabled: boolean;
  recommendations_enabled: boolean;
  lifetime_purchase_enabled: boolean;
};

export type AppConfig = {
  maintenanceMode: boolean;
  adsEnabled: boolean;
  dailyDownloadLimit: number;
  featureFlags: FeatureFlags;
  adsenseClient: string;
  adsenseBannerSlot: string;
  adsenseFeedSlot: string;
  adsenseAnchorSlot: string;
};

export type AdContext = {
  showAds: boolean;
  adsEnabled: boolean;
  adsenseClient: string;
  adsenseBannerSlot: string;
  adsenseFeedSlot: string;
  adsenseAnchorSlot: string;
  displayEcpm: number;
  networks: AdNetworkConfig[];
};

/** Holiday shelves for the home page. Absent once the holidays are over. */
export type HolidayCards = {
  christmas: WallpaperCard[];
  newYear: WallpaperCard[];
};

export type HomePayload = {
  wotd: WallpaperCard | null;
  trending: WallpaperCard[];
  fresh: WallpaperCard[];
  recommended: WallpaperCard[];
  editors: WallpaperCard[];
  /** Most-favorited wallpapers of all time; tops up the homepage's featured picks. */
  loved: WallpaperCard[];
  premium: WallpaperCard[];
  live: WallpaperCard[];
  recent: WallpaperCard[];
  tablet: WallpaperCard[];
  categories: Category[];
  /** Size and 30-day downloads per category, for "Popular categories". */
  categoryStats: CategoryStat[];
  creators: CreatorCard[];
  unreadCount: number;
  hasTaste: boolean;
  notificationsOn: boolean;
  marketplaceOn: boolean;
  holiday?: HolidayCards;
};

export type FavoriteItem = WallpaperCard & {
  contentType: "wallpaper" | "pfp";
};

export type DownloadHistoryItem = WallpaperCard & {
  contentType: "wallpaper" | "pfp" | "banner";
  downloadedAt: string;
  downloadType: string;
};

export type ExploreMeta = {
  categories: Category[];
  popular: string[];
};

export type DownloadRequestResult =
  | {
      status: "ok";
      url: string;
      /**
       * The same object served straight from the image CDN, when one is
       * configured. Tried first so full-size downloads skip the function:
       * no Fast Origin Transfer, and no 4.5 MB response ceiling. `url` stays
       * as the fallback for when the CDN cannot be read cross-origin.
       */
      cdnUrl?: string | null;
      filename: string;
      mime: string;
      isLive: boolean;
      stillUrl: string | null;
      stillFilename: string | null;
    }
  /** `daily`: what a free account may download in a day, or null when it has no limit. */
  | { status: "needs_auth"; daily: number | null }
  /** A free account used its day: `again` is when the next one opens up. */
  | { status: "daily_limit"; daily: number; again: number }
  | { status: "rate_limited" }
  | { status: "error"; message: string };

export type OpsRole = "user" | "creator" | "moderator" | "admin";

export type OpsSession = {
  role: OpsRole | "user";
  canClaim: boolean;
  canModerate: boolean;
  canAdmin: boolean;
  /** Private pages this account may open. The page only learns of them here, so others never see a trace. */
  tools?: { href: string; label: string; hint: string }[];
  /** Only while Pro is open. `until` is set when someone has cancelled. */
  pro?: { active: boolean; until: number | null; price: string; status: "active" | "declined" | "cancelled" | "none" };
};

export type OpsOverview = {
  wallpapers: number;
  approved: number;
  premium: number;
  pending: number;
  downloadsToday: number;
  downloadsYesterday: number;
  downloadsAll: number;
  openReports: number;
  pendingSubmissions: number;
  /** Feedback and wallpaper requests still marked open. */
  openRequests: number;
  users: number;
  premiumSubs: number;
  favorites: number;
  series: OpsSeriesPoint[];
  topWallpapers: OpsTopWallpaper[];
  byType: { type: "free" | "rewarded" | "premium"; count: number }[];
  adImpressionsToday: number;
  adRevenueTodayMicros: number;
  adRevenueAllMicros: number;
  adClicksToday: number;
  adByNetwork: { network: AdNetworkId | string; impressions: number; revenueMicros: number }[];
};

export type OpsSeriesPoint = {
  date: string;
  total: number;
  free: number;
  rewarded: number;
  premium: number;
};

export type OpsTopWallpaper = {
  id: string;
  title: string;
  thumbnailUrl: string;
  downloadCount: number;
  favoriteCount: number;
};

export type OpsWallpaperRow = {
  id: string;
  slug: string;
  title: string;
  categoryName: string;
  accessType: AccessType;
  status: string;
  thumbnailUrl: string;
  downloadCount: number;
  favoriteCount: number;
  deviceType: DeviceType;
  contentType: "wallpaper" | "pfp" | "banner";
  seoTitle: string;
  seoDescription: string;
  altText: string;
  canonicalPath: string;
  robots: string;
};

export type OpsFeaturedRow = {
  id: string;
  slot: string;
  wallpaperId: string;
  title: string;
  thumbnailUrl: string;
};

export type OpsReportRow = {
  id: string;
  wallpaperId: string;
  path: string;
  title: string;
  thumbnailUrl: string;
  reason: string;
  status: string;
  createdAt: string;
};

export type OpsRequestRow = {
  id: string;
  kind: "request" | "feedback";
  topic: string;
  message: string;
  email: string;
  status: string;
  createdAt: string;
};

export type OpsUserRow = {
  userId: string;
  email: string | null;
  name: string | null;
  role: OpsRole;
  status: string;
  isPremium: boolean;
};

export type OpsCategoryRow = {
  id: string;
  slug: string;
  name: string;
  sortOrder: number;
  isVisible: boolean;
  isFeatured: boolean;
  intro: string;
  seoTitle: string;
  seoDescription: string;
  altText: string;
  canonicalPath: string;
  robots: string;
};

export type OpsSettings = {
  maintenanceMode: boolean;
  adsEnabled: boolean;
  dailyDownloadLimit: number;
  creatorSharePercent: number;
  platformSharePercent: number;
  featureFlags: FeatureFlags;
  adsenseClient: string;
  adsenseBannerSlot: string;
  adsenseFeedSlot: string;
  adsenseAnchorSlot: string;
  displayEcpm: number;
  mediation: AdNetworkConfig[];
  storageBackend: "r2" | "supabase" | "database";
  supabaseUrl: string;
  supabaseProjectRef: string;
  storageHasKey: boolean;
  storageBuckets: string[];
  r2AccountId: string;
  r2Bucket: string;
  r2PublicUrl: string;
  r2HasKey: boolean;
  gaId: string;
  gscVerification: string;
  ogImage: string;
};

export type OpsSubmissionRow = {
  id: string;
  title: string;
  submitterName: string | null;
  submitterEmail: string | null;
  thumbnailUrl: string;
  status: string;
  createdAt: string;
  categoryName: string;
  primaryKeyword: string;
  rightsConfirmed: boolean;
  aiGenerated: boolean;
};


/** A wallpaper with a profile picture and a TikTok banner that match it. */
export type MatchingSet = {
  wallpaper: WallpaperCard;
  pfp: WallpaperCard;
  banner: WallpaperCard;
};

/** Phone home extras: sideways shelves and matching sets. */
export type PhoneShelves = {
  animePfps: WallpaperCard[];
  aestheticPfps: WallpaperCard[];
  darkBanners: WallpaperCard[];
  sets: MatchingSet[];
};
