import type { Dispatch, ReactNode, SetStateAction } from "react";
import type { Theme } from "@/shared/utils/theme";
import type { LiveLesson } from "@/features/parent/utils/live-lesson";
import type { ChildDetails } from "@/shared/api/children-api";
import type { ParentNotification } from "@/shared/api/notifications-api";
import { ParentTopBar } from "@/shared/components/parent-frame";
import { FAMILY_BELL_LOOK } from "@/shared/components/frame-look";
import { NotificationsMenu } from "@/shared/components/notifications-menu";
import { LessonNoticeRow } from "@/features/parent/components/lesson-notice-row";
import type { FamilyPlan } from "@/shared/utils/family-plan";
import type { ApiResult } from "@/shared/api/client";

type DashboardTopProps = {
  parentName: string | undefined;
  data: LayoutData;
  lessonNotices: {
    lessons: ReadonlyMap<string, LiveLesson>;
    now: Date;
    popUp: string | undefined;
    inbox: { unread: number } | undefined;
  };
  openNotice: (item: ParentNotification) => boolean;
  kids: ChildDetails[];
  theme: Theme;
  changeTheme: (theme: Theme) => void;
  setMenuOpen: Dispatch<SetStateAction<boolean>>;
  menuId: string;
  /** The way to a bigger plan. */
  offer: ReactNode;
};

/** The bar on top, with the notifications and the menu. */
export function DashboardTop({
  parentName,
  data,
  lessonNotices,
  openNotice,
  kids,
  theme,
  changeTheme,
  setMenuOpen,
  menuId,
  offer,
}: DashboardTopProps) {
  return (
    <ParentTopBar
      parentName={parentName}
      offer={offer}
      bell={
        <NotificationsMenu
          unread={data.unread}
          bulkRead
          counted={lessonNotices.inbox}
          historyPath="dashboard/notifications"
          onOpenItem={openNotice}
          kids={kids}
          specialRow={(item, onRead) => {
            const lesson = lessonNotices.lessons.get(item.id);
            const kid = kids.find(({ id }) => id === item.childId);
            return lesson && kid ? (
              <LessonNoticeRow
                item={item}
                lesson={lesson}
                childName={kid.name}
                now={lessonNotices.now}
                wide
                onRead={onRead}
              />
            ) : undefined;
          }}
          openFor={lessonNotices.popUp}
          buttonClassName={FAMILY_BELL_LOOK}
        />
      }
      theme={theme}
      onThemeChange={changeTheme}
      onOpenMenu={() => setMenuOpen(true)}
      menuId={menuId}
      profilePath="dashboard/parent-profile"
      familyPhone
    />
  );
}

export type LayoutData = {
  children: ApiResult<ChildDetails[]>;
  /** Unread notifications, for the bell's dot (0 when they cannot be read). */
  unread: number;
  plan?: FamilyPlan;
};
