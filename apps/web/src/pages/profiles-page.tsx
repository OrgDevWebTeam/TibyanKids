import { buttonClasses } from "@tibyan/ui";
import { useState } from "react";
import {
  Link,
  redirect,
  useLoaderData,
  useLocation,
  useNavigate,
  type LoaderFunctionArgs,
} from "react-router";
import { LoadFailed } from "@/components/load-failed";
import { PageTitle } from "@/components/page-title";
import { ChildPinScreen } from "./child-pin-screen";
import { listChildren, type ChildProfile } from "@/features/children/children-api";
import { useI18n } from "@/i18n/locale-data";
import { type ApiResult } from "@/lib/api/client";
import { clearActiveChild, getSession, setActiveChild } from "@/lib/session/session-store";

// G08 — profile picker and child PIN (FR-AUTH-002). Parents land here after sign-in, and leaving
// child mode (X05) returns here. Choosing a child opens the child's PIN screen (FE-06, Figma
// "Child World · 6–8", section 1). "Enter child interface" on the dashboard comes here with the
// child's id in the history entry (`{ childId }`), not in the address, and opens that PIN screen.

type ProfilesData = { children: ApiResult<ChildProfile[]> } | null;

/** The history state "Enter child interface" sends: the child whose PIN screen opens first. */
export type ProfilesState = { childId?: string } | null;

export async function loader({ params }: LoaderFunctionArgs): Promise<ProfilesData | Response> {
  const session = getSession();
  // Signed out: the area loader sends the visitor away.
  if (session.status !== "signed-in") return null;
  // Opening the picker ends child mode, so nothing of the previous child stays in memory.
  clearActiveChild();
  const children = await listChildren(session.token);
  // A family with no children starts onboarding (J-01).
  if (children.ok && children.data.length === 0) {
    return redirect(`/${params.locale}/dashboard/add-child`);
  }
  return { children };
}

export function Component() {
  const data = useLoaderData<ProfilesData>();
  const { locale, dict } = useI18n();
  const navigate = useNavigate();
  const asked = (useLocation().state as ProfilesState)?.childId;
  const [selected, setSelected] = useState<ChildProfile | undefined>(() =>
    data?.children.ok ? data.children.data.find((child) => child.id === asked) : undefined,
  );

  function open(child: ChildProfile) {
    setActiveChild({ id: child.id, displayName: child.displayName });
    void navigate(`/${locale}/today`);
  }

  return (
    <>
      <PageTitle title={dict.screens.profiles} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{dict.profiles.title}</h1>
        {/* The parent's way to the dashboard until the parent card (KAN-60) exists. */}
        <Link to={`/${locale}/dashboard`} className={buttonClasses("secondary")}>
          {dict.screens.dashboard}
        </Link>
      </div>
      {data && !data.children.ok && <LoadFailed />}
      {data?.children.ok &&
        (selected ? (
          <ChildPinScreen
            child={selected}
            onCancel={() => setSelected(undefined)}
            onAccepted={() => open(selected)}
          />
        ) : (
          <ProfileGrid profiles={data.children.data} onSelect={setSelected} />
        ))}
    </>
  );
}

const CARD_CLASSES =
  "flex min-h-32 w-full flex-col items-center justify-center gap-2 rounded-control border border-line bg-surface p-4 text-center hover:bg-surface-muted focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";

type ProfileGridProps = {
  profiles: ChildProfile[];
  onSelect: (child: ChildProfile) => void;
};

// The parent card (the way into P01) comes with the parent area (KAN-60).
function ProfileGrid({ profiles, onSelect }: ProfileGridProps) {
  const { dict, locale } = useI18n();

  return (
    <>
      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        {profiles.map((child) => (
          <li key={child.id}>
            <button type="button" className={CARD_CLASSES} onClick={() => onSelect(child)}>
              <span
                aria-hidden="true"
                className="flex size-14 items-center justify-center rounded-full bg-surface-muted text-2xl font-bold"
              >
                {child.displayName.trim().charAt(0)}
              </span>
              <bdi className="text-lg font-semibold">{child.displayName}</bdi>
            </button>
          </li>
        ))}
      </ul>
      <div>
        <Link to={`/${locale}/dashboard/add-child`} className={buttonClasses("secondary")}>
          {dict.profiles.addChild}
        </Link>
      </div>
    </>
  );
}
