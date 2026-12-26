// Who or what an audit event was about, in words, for the platform admin's audit page. Read when the
// page is opened and never saved: the log itself keeps ids only, so nothing about a person stays in it
// once they delete their account. A child is never named: `name` is then their parent's.
import ArabicItem from "../Models/ArabicItem.js";
import ArabicPlan from "../Models/ArabicPlan.js";
import Booking from "../Models/Booking.js";
import Child from "../Models/Child.js";
import Competency from "../Models/Competency.js";
import Content from "../Models/Content.js";
import ContentReport from "../Models/ContentReport.js";
import Coupon from "../Models/Coupon.js";
import Family from "../Models/Family.js";
import GroupSession from "../Models/GroupSession.js";
import Payment from "../Models/Payment.js";
import PlacementItem from "../Models/PlacementItem.js";
import PlanetOrder from "../Models/PlanetOrder.js";
import ProductNews from "../Models/ProductNews.js";
import QuranPlan from "../Models/QuranPlan.js";
import QuranReport from "../Models/QuranReport.js";
import ReferenceRecitation from "../Models/ReferenceRecitation.js";
import StoryTask from "../Models/StoryTask.js";
import SupportFlag from "../Models/SupportFlag.js";
import User from "../Models/User.js";
import WeeklyValue from "../Models/WeeklyValue.js";

const byId = (rows) => new Map(rows.map((row) => [String(row._id), row]));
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
const ayah = ({ surah, ayah: number }) => `${surah}:${number}`;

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

/**
 * Adds `targetName`, and `targetRole` for an account. Null when there is no target, it was deleted, or
 * nothing about it can be shown.
 */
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
