import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowUpRight,
  CalendarDays,
  Globe2,
  MapPin,
  Sparkles,
  UserRound,
} from "lucide-react";
import { getCurrentUserProfile, getProfileById, getPublicProfileActivity } from "@/services";
import { ProfileShareButton } from "./profile-share-button";

interface PageProps {
  params: Promise<{ id: string }>;
}

function formatDate(value: string | null) {
  if (!value) return "Date to be announced";
  return new Intl.DateTimeFormat("en", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

function safeWebsite(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value.startsWith("http") ? value : `https://${value}`);
    return { href: url.toString(), label: url.hostname.replace(/^www\./, "") };
  } catch {
    return null;
  }
}

function EventCard({ event }: { event: {
  id: string; title: string; slug: string | null; cover_image: string | null;
  start_at: string | null; city: string | null; state: string | null; is_online: boolean | null;
} }) {
  return (
    <Link href={event.slug ? `/events/${event.slug}` : `/events/${event.id}`} className="group block">
      <article className="overflow-hidden rounded-2xl border border-neutral-200 bg-white transition duration-200 hover:-translate-y-1 hover:border-violet-200 hover:shadow-xl hover:shadow-violet-950/5">
        <div className="relative aspect-[16/10] overflow-hidden bg-gradient-to-br from-violet-100 via-fuchsia-50 to-neutral-100">
          {event.cover_image ? <img src={event.cover_image} alt="" className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]" /> : (
            <div className="flex h-full items-end p-5"><Sparkles className="h-7 w-7 text-violet-400" /></div>
          )}
        </div>
        <div className="p-4">
          <h3 className="line-clamp-2 font-semibold leading-snug text-neutral-950 group-hover:text-violet-700">{event.title}</h3>
          <p className="mt-3 flex items-center gap-2 text-xs text-neutral-500"><CalendarDays className="h-3.5 w-3.5" />{formatDate(event.start_at)}</p>
          <p className="mt-1.5 text-xs text-neutral-500">{event.is_online ? "Online event" : [event.city, event.state].filter(Boolean).join(", ") || "Location to be announced"}</p>
        </div>
      </article>
    </Link>
  );
}

function CampaignCard({ campaign }: { campaign: {
  id: string; title: string; slug: string | null; description: string | null; generations: number | null;
} }) {
  return (
    <Link href={campaign.slug ? `/campaign/${campaign.slug}` : "#campaigns"} className="group rounded-2xl border border-neutral-200 bg-white p-5 transition hover:-translate-y-1 hover:border-violet-200 hover:shadow-xl hover:shadow-violet-950/5">
      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-50 text-violet-700"><Sparkles className="h-5 w-5" /></div>
      <h3 className="mt-4 font-semibold text-neutral-950 group-hover:text-violet-700">{campaign.title}</h3>
      {campaign.description && <p className="mt-2 line-clamp-2 text-sm leading-6 text-neutral-500">{campaign.description}</p>}
      <p className="mt-4 text-xs text-neutral-400">{campaign.generations ?? 0} creations</p>
    </Link>
  );
}

export default async function PublicProfilePage({ params }: PageProps) {
  const { id } = await params;
  const [{ user }, profile] = await Promise.all([
    getCurrentUserProfile(),
    getProfileById(id),
  ]);

  if (!profile) notFound();

  const isOwner = user?.id === id;
  const isAttendancePublic = (profile.attendance_visibility ?? "public") === "public";
  const activity = await getPublicProfileActivity(id);
  const profileName = profile.display_name || profile.full_name || profile.name || "Attend member";
  const username = profile.username ? `@${profile.username}` : null;
  const website = safeWebsite(profile.website);
  const attendedEvents = isAttendancePublic ? activity.attendedEvents : [];
  const createdEvents = activity.createdEvents;
  const campaigns = activity.createdCampaigns;
  const cover = profile.cover_url;
  const avatar = profile.avatar_url;
  const joinedDate = profile.created_at ? formatDate(profile.created_at) : null;

  const stats = [
    { value: createdEvents.length, label: "Events created" },
    { value: attendedEvents.length, label: "Events attended" },
    { value: campaigns.length, label: "Campaigns created" },
  ];

  return (
    <main className="min-h-screen bg-[#faf9fc] pb-20">
      <div className="mx-auto max-w-6xl px-4 pb-12 pt-5 sm:px-6 lg:px-8">
        <div className="overflow-hidden rounded-[28px] border border-neutral-200/80 bg-white shadow-[0_18px_60px_-38px_rgba(40,20,70,0.25)]">
          <div className="relative h-44 overflow-hidden bg-[radial-gradient(circle_at_18%_25%,rgba(196,181,253,0.9),transparent_35%),linear-gradient(115deg,#f5f0ff_0%,#f8f5ff_45%,#eee9fb_100%)] sm:h-60">
            {cover && <img src={cover} alt="" className="h-full w-full object-cover" />}
            <div className="absolute inset-0 bg-gradient-to-t from-black/10 to-transparent" />
            <span className="absolute bottom-5 left-6 text-[10px] font-semibold uppercase tracking-[0.28em] text-violet-900/55">A life in moments</span>
          </div>

          <div className="px-5 pb-6 sm:px-9 sm:pb-8">
            <div className="-mt-12 flex flex-col gap-5 sm:-mt-16 sm:flex-row sm:items-end sm:justify-between">
              <div className="flex min-w-0 items-end gap-4 sm:gap-5">
                <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-[25px] border-[5px] border-white bg-violet-100 shadow-lg sm:h-32 sm:w-32 sm:rounded-[30px]">
                  {avatar ? <img src={avatar} alt={profileName} className="h-full w-full object-cover" /> : <div className="flex h-full w-full items-center justify-center text-violet-700"><UserRound className="h-10 w-10 sm:h-12 sm:w-12" /></div>}
                </div>
                <div className="min-w-0 pb-1">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-violet-600">Attend profile</p>
                  <h1 className="mt-1 truncate text-2xl font-semibold tracking-tight text-neutral-950 sm:text-3xl">{profileName}</h1>
                  {username && <p className="mt-1 text-sm text-neutral-500">{username}</p>}
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2 sm:pb-1">
                {isOwner && <Link href="/profile/edit" className="inline-flex h-10 items-center rounded-full border border-neutral-200 px-4 text-sm font-semibold text-neutral-700 transition hover:bg-neutral-50">Edit profile</Link>}
                <ProfileShareButton name={profileName} />
              </div>
            </div>

            {profile.bio && <p className="mt-6 max-w-3xl text-[15px] leading-7 text-neutral-600">{profile.bio}</p>}
            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-neutral-500">
              {profile.location && <span className="inline-flex items-center gap-2"><MapPin className="h-4 w-4 text-violet-500" />{profile.location}</span>}
              {website && <a href={website.href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-violet-700 hover:underline"><Globe2 className="h-4 w-4" />{website.label}<ArrowUpRight className="h-3 w-3" /></a>}
              {joinedDate && <span>On Attend since {joinedDate}</span>}
            </div>

            <div className="mt-7 grid grid-cols-3 divide-x divide-neutral-200 rounded-2xl border border-neutral-200 bg-neutral-50/80 py-4">
              {stats.map((stat) => <div key={stat.label} className="px-2 text-center"><p className="text-2xl font-semibold tracking-tight text-neutral-950 sm:text-3xl">{stat.value}</p><p className="mt-1 text-[10px] font-medium leading-4 text-neutral-500 sm:text-xs">{stat.label}</p></div>)}
            </div>
          </div>

          <nav aria-label="Profile sections" className="flex gap-7 overflow-x-auto border-t border-neutral-200 px-5 sm:px-9">
            {[["overview","Overview"],["events","Events"],["campaigns","Campaigns"],["about","About"]].map(([href,label],index) => (
              <a key={href} href={`#${href}`} className={`relative shrink-0 py-4 text-sm font-semibold ${index===0 ? "text-violet-700" : "text-neutral-500 hover:text-neutral-900"}`}>{label}{index===0 && <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-violet-600" />}</a>
            ))}
          </nav>
        </div>

        <section id="overview" className="scroll-mt-24 pt-9">
          <div className="flex items-end justify-between gap-4">
            <div><p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-violet-600">The highlights</p><h2 className="mt-2 text-2xl font-semibold tracking-tight text-neutral-950">A little of what {profileName.split(" ")[0]} is up to</h2></div>
          </div>
          {createdEvents[0] ? (
            <div className="mt-6 grid gap-5 lg:grid-cols-[1.45fr_1fr]">
              <div><p className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-neutral-400">Featured event</p><EventCard event={createdEvents[0]} /></div>
              <div className="flex flex-col justify-between rounded-2xl border border-violet-100 bg-gradient-to-br from-violet-50 via-white to-fuchsia-50 p-6 sm:p-7">
                <div><span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-white text-violet-700 shadow-sm"><Sparkles className="h-5 w-5" /></span><p className="mt-6 text-[10px] font-semibold uppercase tracking-[0.2em] text-violet-600">Made to bring people together</p><h3 className="mt-2 text-2xl font-semibold leading-tight tracking-tight text-neutral-950">Discover the events and ideas behind this profile.</h3><p className="mt-3 text-sm leading-6 text-neutral-600">Explore the experiences {profileName.split(" ")[0]} creates and the moments they choose to share.</p></div>
                <a href="#events" className="mt-7 inline-flex items-center gap-2 text-sm font-semibold text-violet-700">Explore events <ArrowUpRight className="h-4 w-4" /></a>
              </div>
            </div>
          ) : <div className="mt-5 rounded-2xl border border-dashed border-neutral-300 bg-white p-8 text-sm text-neutral-500">No public events to feature just yet.</div>}
          {campaigns[0] && <div className="mt-8"><div className="mb-3 flex items-center justify-between"><h3 className="text-lg font-semibold text-neutral-950">Campaigns created</h3><a href="#campaigns" className="text-sm font-semibold text-violet-700">View all</a></div><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><CampaignCard campaign={campaigns[0]} /></div></div>}
        </section>

        <section id="events" className="scroll-mt-24 pt-12">
          <div className="border-b border-neutral-200 pb-4"><p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-violet-600">In the community</p><h2 className="mt-2 text-2xl font-semibold tracking-tight text-neutral-950">Events</h2><p className="mt-1 text-sm text-neutral-500">Experiences created and attended.</p></div>
          <div className="mt-7">
            <div className="mb-4 flex items-center justify-between"><h3 className="text-lg font-semibold text-neutral-900">Created</h3><span className="text-xs text-neutral-400">{createdEvents.length} public</span></div>
            {createdEvents.length ? <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{createdEvents.map(event => <EventCard key={event.id} event={event} />)}</div> : <p className="rounded-2xl border border-dashed border-neutral-300 bg-white p-6 text-sm text-neutral-500">No public events created yet.</p>}
          </div>
          <div className="mt-10">
            <div className="mb-4 flex items-center justify-between"><h3 className="text-lg font-semibold text-neutral-900">Attended</h3><span className="text-xs text-neutral-400">{attendedEvents.length} public</span></div>
            {!isAttendancePublic ? <p className="rounded-2xl border border-neutral-200 bg-white p-6 text-sm text-neutral-500">This member keeps their attended events private.</p> : attendedEvents.length ? <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{attendedEvents.map(event => <EventCard key={event.id} event={event} />)}</div> : <p className="rounded-2xl border border-dashed border-neutral-300 bg-white p-6 text-sm text-neutral-500">No public attended events to show yet.</p>}
          </div>
        </section>

        <section id="campaigns" className="scroll-mt-24 pt-12">
          <div className="border-b border-neutral-200 pb-4"><p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-violet-600">Creative participation</p><h2 className="mt-2 text-2xl font-semibold tracking-tight text-neutral-950">Campaigns</h2><p className="mt-1 text-sm text-neutral-500">Campaigns published by this member.</p></div>
          <div className="mt-7"><h3 className="mb-4 text-lg font-semibold text-neutral-900">Created</h3>{campaigns.length ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{campaigns.map(campaign => <CampaignCard key={campaign.id} campaign={campaign} />)}</div> : <p className="rounded-2xl border border-dashed border-neutral-300 bg-white p-6 text-sm text-neutral-500">No public campaigns created yet.</p>}</div>
          <p className="mt-5 rounded-xl bg-violet-50/70 px-4 py-3 text-xs leading-5 text-violet-800">Campaigns joined are not shown yet. Attend does not currently store individual campaign-join history.</p>
        </section>

        <section id="about" className="scroll-mt-24 pt-12">
          <div className="border-b border-neutral-200 pb-4"><p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-violet-600">A bit more</p><h2 className="mt-2 text-2xl font-semibold tracking-tight text-neutral-950">About</h2></div>
          <div className="mt-6 grid gap-4 rounded-2xl border border-neutral-200 bg-white p-6 sm:grid-cols-2">
            {profile.bio && <div className="sm:col-span-2"><p className="text-xs font-semibold uppercase tracking-wider text-neutral-400">Bio</p><p className="mt-2 text-sm leading-7 text-neutral-700">{profile.bio}</p></div>}
            {profile.location && <div><p className="text-xs font-semibold uppercase tracking-wider text-neutral-400">Based in</p><p className="mt-2 text-sm text-neutral-800">{profile.location}</p></div>}
            {website && <div><p className="text-xs font-semibold uppercase tracking-wider text-neutral-400">Website</p><a href={website.href} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-sm text-violet-700 hover:underline">{website.label}<ArrowUpRight className="h-3 w-3" /></a></div>}
            {joinedDate && <div><p className="text-xs font-semibold uppercase tracking-wider text-neutral-400">Member since</p><p className="mt-2 text-sm text-neutral-800">{joinedDate}</p></div>}
            {!profile.bio && !profile.location && !website && <p className="text-sm text-neutral-500">No additional details have been shared.</p>}
          </div>
        </section>

        {isOwner && <div className="mt-12 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-violet-100 bg-violet-50/70 p-5"><div><p className="font-semibold text-neutral-900">Your profile, your choices</p><p className="mt-1 text-sm text-neutral-600">Update your public details and attendance visibility.</p></div><Link href="/profile/edit" className="rounded-full bg-violet-700 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-violet-800">Edit profile</Link></div>}
      </div>
    </main>
  );
}
