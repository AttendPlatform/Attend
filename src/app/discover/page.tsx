import type { Metadata } from "next";
import DiscoverHub from "@/components/discover/DiscoverHub";
import {
  getActiveBannersForPlacement,
  getActiveFeaturedEvents,
} from "@/services/promotions.service";

export const metadata: Metadata = {
  title: "Discover Events | EventSocial",
  description:
    "Explore events, find experiences worth showing up for, and discover communities on EventSocial.",
  openGraph: {
    title: "Discover Events | EventSocial",
    description:
      "Explore events, find experiences worth showing up for, and discover communities on EventSocial.",
  },
};

export default async function DiscoverPage() {
  const [featuredEvents, discoverBanners] = await Promise.all([
    getActiveFeaturedEvents("discover"),
    getActiveBannersForPlacement("discover"),
  ]);

  return (
    <DiscoverHub
      initialFeaturedEvents={featuredEvents}
      initialBanners={discoverBanners}
    />
  );
}
