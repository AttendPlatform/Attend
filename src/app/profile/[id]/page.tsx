import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarDays, MapPin, Globe2, ArrowUpRight, Sparkles, UserRound, Ticket, Megaphone } from "lucide-react";
import { getCurrentUserProfile, getProfileById, getPublicProfileActivity, isProfileBlockedByCurrentUser } from "@/services";
import { ProfileShareButton } from "./profile-share-button";
import { ProfileActions } from "./profile-actions";

interface PageProps { params: Promise<{ id: string }> }

function dateLabel(value: string | null) {
  if (!value) return "Date to be announced";
  return new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", year: "numeric" }).format(new Date(value));
}

function websiteLink(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value.startsWith("http") ? value : "https://" + value);
    return { href: url.toString(), label: url.hostname.replace(/^www\./, "") };
  } catch { return null; }
}

type EventItem = {
  id: string; title: string; slug: string | null; cover_image: string | null;
  start_at: string | null; city: string | null; state: string | null; is_online: boolean | null;
};

function EventCard({ event }: { event: EventItem }) {
  return <Link href={"/events/" + event.id} className="group block">
    <article className="overflow-hidden rounded-2xl border border-[#e9e7e2] bg-white transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-neutral-900/5">
      <div className="relative aspect-[1.55] overflow-hidden bg-[#f0eee8]">
        {event.cover_image ? <img src={event.cover_image} alt="" className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]" /> : <div className="flex h-full items-center justify-center bg-gradient-to-br from-[#eee9ff] to-[#f7f3ed]"><CalendarDays className="h-8 w-8 text-violet-300" /></div>}
      </div>
      <div className="p-4">
        <h3 className="line-clamp-2 text-[15px] font-semibold leading-6 text-[#25231f] group-hover:text-violet-700">{event.title}</h3>
        <p className="mt-3 flex items-center gap-2 text-xs text-[#77746e]"><CalendarDays className="h-3.5 w-3.5" />{dateLabel(event.start_at)}</p>
        <p className="mt-1.5 text-xs text-[#77746e]">{event.is_online ? "Online event" : [event.city, event.state].filter(Boolean).join(", ") || "Location to be announced"}</p>
      </div>
    </article>
  </Link>;
}

type CampaignItem = { id: string; title: string; slug: string | null; description: string | null; generations: number | null };
function CampaignCard({ campaign }: { campaign: CampaignItem }) {
  return <Link href={campaign.slug ? "/campaign/" + campaign.slug : "/discover"} className="group block rounded-2xl border border-[#e9e7e2] bg-white p-5 transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-neutral-900/5">
    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#f0ebff] text-violet-700"><Megaphone className="h-5 w-5" /></div>
    <h3 className="mt-4 font-semibold text-[#25231f] group-hover:text-violet-700">{campaign.title}</h3>
    {campaign.description && <p className="mt-2 line-clamp-2 text-sm leading-6 text-[#77746e]">{campaign.description}</p>}
    <p className="mt-4 text-xs text-[#99958d]">{campaign.generations ?? 0} creations</p>
  </Link>;
}

function SectionHeading({ eyebrow, title, description }: { eyebrow: string; title: string; description?: string }) {
  return <div className="border-b border-[#e9e7e2] pb-4"><p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-violet-700">{eyebrow}</p><h2 className="mt-1.5 text-xl font-semibold tracking-tight text-[#25231f]">{title}</h2>{description && <p className="mt-1 text-sm text-[#77746e]">{description}</p>}</div>;
}

export default async function PublicProfilePage({ params }: PageProps) {
  const { id } = await params;
  const [{ user }, profile] = await Promise.all([getCurrentUserProfile(), getProfileById(id)]);
  if (!profile) notFound();
  const isOwner = user?.id === id;
  if (!isOwner && await isProfileBlockedByCurrentUser(id)) notFound();
  const activity = await getPublicProfileActivity(id, isOwner);
  const name = profile.display_name || profile.full_name || profile.name || "Attend member";
  const website = websiteLink(profile.website);
  const attended = activity.attendedEvents;
  const hosted = activity.createdEvents;
  const campaigns = activity.createdCampaigns;
  const attendanceRecords = activity.attendanceRecords ?? [];
  const dateJoined = profile.created_at ? dateLabel(profile.created_at) : null;

  return <main className="min-h-screen bg-[#faf9f5] pb-16">
    <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-6 lg:px-8">
      <div className="mb-5 flex items-center justify-between">
        <Link href="/discover" className="text-sm font-medium text-[#77746e] transition hover:text-violet-700">Discover</Link>
        <span className="text-xs font-semibold tracking-[0.16em] text-[#9a968d]">ATTEND / PROFILE</span>
      </div>

      <section className="overflow-hidden rounded-[26px] border border-[#e9e7e2] bg-white">
        <div className="relative h-36 overflow-hidden bg-[linear-gradient(115deg,#e8e0ff,#f6f1e9_55%,#e9e4f8)] sm:h-48">
          {profile.cover_url && <img src={profile.cover_url} alt="" className="h-full w-full object-cover" />}
          <div className="absolute inset-0 bg-gradient-to-t from-black/10 to-transparent" />
        </div>
        <div className="px-5 pb-5 sm:px-8 sm:pb-7">
          <div className="-mt-11 flex flex-col gap-4 sm:-mt-14 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex min-w-0 items-end gap-4">
              <div className="h-24 w-24 shrink-0 overflow-hidden rounded-[23px] border-4 border-white bg-[#eee9ff] shadow-md sm:h-28 sm:w-28">
                {profile.avatar_url ? <img src={profile.avatar_url} alt={name} className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-violet-700"><UserRound className="h-10 w-10" /></div>}
              </div>
              <div className="min-w-0 pb-1">
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-violet-700">Member profile</p>
                <h1 className="mt-1 truncate text-2xl font-semibold tracking-tight text-[#25231f] sm:text-[30px]">{name}</h1>
                {profile.username && <p className="mt-0.5 text-sm text-[#8a867e]">@{profile.username}</p>}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2 pb-1">
              {isOwner && <Link href="/profile/edit" className="rounded-full border border-[#dedbd4] px-4 py-2.5 text-sm font-semibold text-[#4e4a43] transition hover:bg-[#faf9f5]">Edit profile</Link>}
              <ProfileShareButton name={name} />
            </div>
          </div>
          {profile.bio && <p className="mt-5 max-w-2xl text-sm leading-7 text-[#656159]">{profile.bio}</p>}
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#858178]">
            {profile.location && <span className="inline-flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5" />{profile.location}</span>}
            {website && <a href={website.href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-violet-700 hover:underline"><Globe2 className="h-3.5 w-3.5" />{website.label}<ArrowUpRight className="h-3 w-3" /></a>}
            {dateJoined && <span>Member since {dateJoined}</span>}
          </div>
          <div className="mt-6 flex max-w-xl divide-x divide-[#e9e7e2] border-y border-[#e9e7e2] py-3">
            <div className="flex-1 pr-4"><p className="text-xl font-semibold text-[#25231f]">{hosted.length}</p><p className="mt-0.5 text-xs text-[#858178]">Hosted</p></div>
            <div className="flex-1 px-4"><p className="text-xl font-semibold text-[#25231f]">{attended.length}</p><p className="mt-0.5 text-xs text-[#858178]">Attended</p></div>
            <div className="flex-1 pl-4"><p className="text-xl font-semibold text-[#25231f]">{campaigns.length}</p><p className="mt-0.5 text-xs text-[#858178]">Campaigns</p></div>
          </div>
        </div>
        <nav aria-label="Profile sections" className="flex gap-7 overflow-x-auto border-t border-[#e9e7e2] px-5 sm:px-8">
          {[[ "hosted", "Hosted" ], [ "attended", "Attended" ], [ "campaigns", "Campaigns" ]].map(([href, label], index) => <a key={href} href={"#" + href} className={"relative shrink-0 py-4 text-sm font-semibold " + (index === 0 ? "text-violet-700" : "text-[#858178] hover:text-[#25231f]")}>{label}{index === 0 && <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-violet-700" />}</a>)}
        </nav>
      </section>

      <div className="mt-8 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-12">
          <section id="hosted" className="scroll-mt-8">
            <SectionHeading eyebrow="Created by this member" title="Hosted events" description="Events this member has published on Attend." />
            {hosted.length ? <div className="mt-5 grid gap-4 sm:grid-cols-2">{hosted.map(event => <EventCard key={event.id} event={event} />)}</div> : <div className="mt-5 rounded-2xl border border-dashed border-[#dedbd4] bg-white p-8 text-center"><CalendarDays className="mx-auto h-7 w-7 text-[#b7b2a8]" /><p className="mt-3 text-sm text-[#77746e]">No hosted events yet.</p></div>}
          </section>

          <section id="attended" className="scroll-mt-8">
            <SectionHeading eyebrow="Out and about" title="Attended events" description="A selection of events this member has attended." />
            {attended.length ? <div className="mt-5 grid gap-4 sm:grid-cols-2">{attended.map(event => <EventCard key={event.id} event={event} />)}</div> : <div className="mt-5 rounded-2xl border border-dashed border-[#dedbd4] bg-white p-8 text-center"><Ticket className="mx-auto h-7 w-7 text-[#b7b2a8]" /><p className="mt-3 text-sm text-[#77746e]">{isOwner ? "Your attended events will appear here." : "No public attended events to show."}</p></div>}
          </section>

          <section id="campaigns" className="scroll-mt-8">
            <SectionHeading eyebrow="Creative expression" title="Campaigns" description="Campaigns created by this member." />
            {campaigns.length ? <div className="mt-5 grid gap-4 sm:grid-cols-2">{campaigns.map(campaign => <CampaignCard key={campaign.id} campaign={campaign} />)}</div> : <div className="mt-5 rounded-2xl border border-dashed border-[#dedbd4] bg-white p-8 text-center"><Megaphone className="mx-auto h-7 w-7 text-[#b7b2a8]" /><p className="mt-3 text-sm text-[#77746e]">No public campaigns yet.</p></div>}
          </section>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-6">
          <div className="rounded-2xl border border-[#e9e7e2] bg-white p-5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-violet-700">Share this profile</p>
            <h2 className="mt-2 text-lg font-semibold text-[#25231f]">Know someone who should connect?</h2>
            <p className="mt-1 text-sm leading-6 text-[#77746e]">Share this profile so others can discover their events and campaigns.</p>
            <div className="mt-4"><ProfileShareButton name={name} /></div>
          </div>
          <ProfileActions profileId={id} profileName={name} isOwner={isOwner} attendanceVisibility={profile.attendance_visibility ?? "public"} attendanceEvents={attended.map(event => ({ id: event.id, title: event.title, visibility: (attendanceRecords.find((record) => record.event_id === event.id) as { profile_visibility?: string | null } | undefined)?.profile_visibility ?? "default" }))} />
          {isOwner && <div className="rounded-2xl bg-[#f0ecff] p-5"><div className="flex items-center gap-2 text-violet-800"><Sparkles className="h-4 w-4" /><p className="text-sm font-semibold">Your profile, your story</p></div><p className="mt-2 text-xs leading-5 text-violet-900/75">Hosted events and campaigns you create remain public. You can control the visibility of your attendance.</p><Link href="/profile/edit" className="mt-3 inline-flex text-sm font-semibold text-violet-800 hover:underline">Edit profile details <ArrowUpRight className="ml-1 h-3.5 w-3.5" /></Link></div>}
        </aside>
      </div>
    </div>
  </main>;
}
