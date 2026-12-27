import mongoose from "mongoose";
import { assertChildInFamily } from "../../../shared/security/assertChildInFamily.js";

// One child's seat in a group session (GroupSession.js). Other families never see it: they only see
// how many seats are left.
const groupEnrollmentSchema = new mongoose.Schema(
  {
    sessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "GroupSession",
      required: true,
      immutable: true,
    },

    familyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Family",
      required: true,
      immutable: true,
    },

    childId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Child",
      required: true,
      immutable: true,
    },

    // The child's assignment to the teacher. Null for a teacher the child does not have: then the
    // seat alone opens the child to the teacher, for this session only (seatedChildFor). Ending the
    // assignment gives the seat back.
    assignmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "TeacherAssignment",
      default: null,
    },

    status: { type: String, enum: ["active", "cancelled"], default: "active" },

    cancelledAt: { type: Date, default: null },

    enrolledBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
  },
  { timestamps: true },
);

groupEnrollmentSchema.pre("validate", async function () {
  await assertChildInFamily(this, { requireActive: true });
});

// One seat per child and session
groupEnrollmentSchema.index(
  { sessionId: 1, childId: 1 },
  { unique: true, partialFilterExpression: { status: "active" } },
);
groupEnrollmentSchema.index({ childId: 1, status: 1 });
groupEnrollmentSchema.index({ assignmentId: 1, status: 1 });

const GroupEnrollment = mongoose.model("GroupEnrollment", groupEnrollmentSchema);
export default GroupEnrollment;
