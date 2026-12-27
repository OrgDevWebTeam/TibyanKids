// What the parent is told when the teacher submits a note about a session (FR-NOT-001, design "13 ·
// Notifications"): once per note.
import Family from "../../accounts/models/Family.js";
import Notification from "../../accounts/models/Notification.js";
import User from "../../accounts/models/User.js";

/** Tells the parent about the teacher's note, unless they turned these off. */
export async function tellSessionNote(note, { child, teacher, topic, subject }) {
  const family = await Family.findById(note.familyId).select("parentId").lean();
  const parent = await User.findById(family?.parentId).select("preferences").lean();
  if (!parent || parent.preferences?.notifications?.teacherNotes === false) return;
  const notice = { userId: parent._id, reminderKey: `note:${note._id}` };
  if (await Notification.exists(notice)) return;
  try {
    await Notification.create({
      ...notice,
      type: "session_note",
      familyId: note.familyId,
      childId: note.childId,
      noteId: note._id,
      ...(subject && { subject }),
      title: {
        en: `${child.name}: new note from ${teacher.name ?? "the teacher"}`,
        ar: `${child.name}: ملاحظة جديدة من ${teacher.name ?? "المعلّم"}`,
      },
      details: {
        en: `On the ${topic ? `${topic} session` : "session"} · reply there if you like.`,
        ar: `على ${topic ? `جلسة ${topic}` : "الجلسة"} · الرد اختياري ويمكنك كتابته على الجلسة.`,
      },
    });
  } catch (error) {
    // Saved twice at the same moment: the other one told them
    if (error.code !== 11000) throw error;
  }
}
