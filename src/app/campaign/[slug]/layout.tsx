import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";

type CampaignLayoutProps = {
  children: React.ReactNode;
};

type CampaignMetadataProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({
  params,
}: CampaignMetadataProps): Promise<Metadata> {
  const { slug } = await params;
  const supabase = await createClient();

  const { data: campaign } = await supabase
    .from("campaigns")
    .select("id, title, description, event_id")
    .eq("slug", slug)
    .eq("status", "published")
    .maybeSingle();

  if (!campaign) {
    return {
      title: "Campaign | EventSocial",
      description:
        "Discover event campaigns and create a version to share with your community on EventSocial.",
    };
  }

  let imageUrl: string | null = null;

  const { data: template } = await supabase
    .from("campaign_templates")
    .select("asset_url")
    .eq("campaign_id", campaign.id)
    .eq("is_active", true)
    .maybeSingle();

  imageUrl = template?.asset_url ?? null;

  if (!imageUrl && campaign.event_id) {
    const { data: event } = await supabase
      .from("events")
      .select("cover_image")
      .eq("id", campaign.event_id)
      .maybeSingle();

    imageUrl = event?.cover_image ?? null;
  }

  const title = `${campaign.title} | EventSocial`;
  const description =
    campaign.description?.trim() ||
    `Create and share your version of ${campaign.title} on EventSocial.`;
  const url = `https://eventsocial.co/campaign/${encodeURIComponent(slug)}`;
  const images = imageUrl ? [{ url: imageUrl, alt: campaign.title }] : undefined;

  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      siteName: "EventSocial",
      title: campaign.title,
      description,
      url,
      images,
    },
    twitter: {
      card: imageUrl ? "summary_large_image" : "summary",
      title: campaign.title,
      description,
      images: imageUrl ? [imageUrl] : undefined,
    },
  };
}

export default function CampaignLayout({ children }: CampaignLayoutProps) {
  return children;
}
