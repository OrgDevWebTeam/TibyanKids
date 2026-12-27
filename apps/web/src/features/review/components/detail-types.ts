import type { Kind } from "@/features/review/components/controls";
import type { Words, Question } from "./question-preview";

export type Content = {
  _id: string;
  code?: string | null;
  /** None for a family task. */
  domain?: "faith" | "arabic" | "quran" | "character" | "future_skills" | null;
  title: string;
  type: Kind;
  ageBand: string;
  level: string;
  levels?: string[];
  version: number;
  status: "approved" | "rejected" | "in_review" | "published" | "draft" | "archived";
  description?: string;
  taskText?: string;
  taskDate?: string;
  taskDates?: string[];
  starter?: boolean;
  ageBands?: string[];
  link?: { kind?: "content" | "quran" | "arabic" } | null;
  outcomes?: string[];
  challenge?: { question: string };
  reviewedBy?: string;
  publishDate?: string;
  assignedReviewer?: { name: string };
  rejection?: { notes: string[] };
  reviewComments?: { body: string; at: string }[];
  /** A story's or a planet lesson's video. */
  video?: { status: string } | null;
  material?: {
    format: string;
    title?: Words;
    text?: string;
    slides?: { title: string; text: string }[];
    questions?: Question[];
  };
};
