// Who or what an audit event was about, in words, for the platform admin's audit page. Read when the
// page is opened and never saved: the log itself keeps ids only, so nothing about a person stays in it
// once they delete their account. A child is never named: `name` is then their parent's.
import ArabicItem from "../../features/arabic/models/ArabicItem.js";
import ArabicPlan from "../../features/arabic/models/ArabicPlan.js";
import Booking from "../../features/teaching/models/Booking.js";
import Child from "../../features/children/models/Child.js";
import Competency from "../../features/progress/models/Competency.js";
import Content from "../../features/content/models/Content.js";
import ContentReport from "../../features/content/models/ContentReport.js";
import Coupon from "../../features/billing/models/Coupon.js";
import Family from "../../features/accounts/models/Family.js";
import GroupSession from "../../features/teaching/models/GroupSession.js";
import Payment from "../../features/billing/models/Payment.js";
import PlacementItem from "../../features/placement/models/PlacementItem.js";
import PlanetOrder from "../../features/content/models/PlanetOrder.js";
import ProductNews from "../../features/admin/models/ProductNews.js";
import QuranPlan from "../../features/quran/models/QuranPlan.js";
import QuranReport from "../../features/quran/models/QuranReport.js";
import ReferenceRecitation from "../../features/quran/models/ReferenceRecitation.js";
import StoryTask from "../../features/tasks/models/StoryTask.js";
import SupportFlag from "../../features/children/models/SupportFlag.js";
import User from "../../features/accounts/models/User.js";
import WeeklyValue from "../../features/progress/models/WeeklyValue.js";

/** The rows by id. */
const byId = (rows) => new Map(rows.map((row) => [String(row._id), row]));
/** These records, by id. */
const read = async (Model, ids, fields) =>
  byId(
    await Model.find({ _id: { $in: ids } })
      .select(fields)
      .lean(),
  );

// One field of the record says what it is
const from = (Model, fields, name) => async (ids) => {
  const found = await read(Model, ids, fields);
  return new Map([...found].map(([id, row]) => [id, { name: name(row) ?? null }]));
};
/** Surah and ayah as one text. */
const ayah = ({ surah, ayah: number }) => `${surah}:${number}`;

/** The parents of these families. */
async function parentsOf(familyIds) {
  const families = await read(Family, familyIds, "parentId");
  const parents = await read(
    User,
    [...families.values()].map((family) => family.parentId),
    "name",
  );
  return (familyId) => parents.get(String(families.get(String(familyId))?.parentId))?.name ?? null;
}

const READERS = {
  async User(ids) {
    const users = await read(User, ids, "name role");
    return new Map([...users].map(([id, { name, role }]) => [id, { name: name ?? null, role }]));
  },
  async Child(ids) {
    const children = await read(Child, ids, "familyId");
    const parentOf = await parentsOf([...children.values()].map((child) => child.familyId));
    return new Map([...children].map(([id, child]) => [id, { name: parentOf(child.familyId) }]));
  },
  async Family(ids) {
    const parentOf = await parentsOf(ids);
    return new Map(ids.map((id) => [id, { name: parentOf(id) }]));
  },
  // A weekly lesson has no title: its teacher says which one it is
  async Booking(ids) {
    const bookings = await read(Booking, ids, "teacherId");
    const teachers = await read(
      User,
      [...bookings.values()].map((booking) => booking.teacherId),
      "name",
    );
    return new Map(
      [...bookings].map(([id, { teacherId }]) => [
        id,
        { name: teachers.get(String(teacherId))?.name ?? null },
      ]),
    );
  },
  async StoryTask(ids) {
    const tasks = await read(StoryTask, ids, "storyId");
    const stories = await read(
      Content,
      [...tasks.values()].map((task) => task.storyId),
      "title",
    );
    return new Map(
      [...tasks].map(([id, { storyId }]) => [
        id,
        { name: stories.get(String(storyId))?.title ?? null },
      ]),
    );
  },
  Content: from(Content, "title", (row) => row.title),
  GroupSession: from(GroupSession, "title", (row) => row.title),
  Coupon: from(Coupon, "code", (row) => row.code),
  Payment: from(
    Payment,
    "amountCents currency",
    (row) => `${(row.amountCents / 100).toFixed(2)} ${row.currency}`,
  ),
  ProductNews: from(ProductNews, "subject", (row) => row.subject),
  SupportFlag: from(SupportFlag, "reference", (row) => row.reference),
  ContentReport: from(ContentReport, "reference", (row) => row.reference),
  ArabicItem: from(ArabicItem, "text", (row) => row.text),
  ArabicPlan: from(ArabicPlan, "level", (row) => row.level),
  QuranPlan: from(QuranPlan, "level", (row) => row.level),
  PlanetOrder: from(PlanetOrder, "planet", (row) => row.planet),
  PlacementItem: from(PlacementItem, "code", (row) => row.code),
  Competency: from(Competency, "code", (row) => row.code),
  WeeklyValue: from(WeeklyValue, "week", (row) => row.week),
  ReferenceRecitation: from(ReferenceRecitation, "surah ayah", ayah),
  QuranReport: from(QuranReport, "surah ayah", ayah),
};

/** Adds the name of what each event is about, or null. */
export async function withTargets(events) {
  const wanted = Map.groupBy(
    events.filter((event) => event.targetId && Object.hasOwn(READERS, event.targetType)),
    (event) => event.targetType,
  );
  const found = new Map(
    await Promise.all(
      [...wanted].map(async ([type, rows]) => {
        const ids = [...new Set(rows.map((row) => String(row.targetId)))];
        return [type, await READERS[type](ids)];
      }),
    ),
  );
  return events.map((event) => {
    const target = found.get(event.targetType)?.get(String(event.targetId));
    return { ...event, targetName: target?.name ?? null, targetRole: target?.role ?? null };
  });
}
