import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';
import type { WebinarStatus } from '@acevector/shared';

export interface QuizQuestionSubdoc {
  id: string;
  question: string;
  options: string[];
  answerIndex: 0 | 1 | 2 | 3;
  explanation: string;
  topic: string;
}

export interface WebinarDocument extends Document {
  sourceId: Types.ObjectId;
  driveFileId: string;
  driveUrl: string;
  driveName: string;
  mimeType: string;
  driveModifiedTime: Date;
  contentHash: string;
  status: WebinarStatus;
  error?: string;
  title: string;
  summary: { en: string; hi: string };
  takeaways: { en: string[]; hi: string[] };
  tags: string[];
  readMinutes: number;
  quiz: QuizQuestionSubdoc[];
  hasQuiz: boolean;
  publishedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const quizQuestionSchema = new Schema<QuizQuestionSubdoc>(
  {
    id: { type: String, required: true },
    question: { type: String, required: true },
    options: { type: [String], required: true },
    answerIndex: { type: Number, required: true, min: 0, max: 3 },
    explanation: { type: String, required: true },
    topic: { type: String, required: true },
  },
  { _id: false },
);

const webinarSchema = new Schema<WebinarDocument>(
  {
    sourceId: { type: Schema.Types.ObjectId, ref: 'Source', required: true, index: true },
    driveFileId: { type: String, required: true, unique: true },
    driveUrl: { type: String, required: true },
    driveName: { type: String, required: true },
    mimeType: { type: String, required: true },
    driveModifiedTime: { type: Date, required: true },
    contentHash: { type: String, required: true },
    status: {
      type: String,
      enum: ['processing', 'published', 'failed', 'unpublished'],
      required: true,
      default: 'processing',
      index: true,
    },
    error: { type: String },
    title: { type: String, required: true },
    summary: {
      en: { type: String, default: '' },
      hi: { type: String, default: '' },
    },
    takeaways: {
      en: { type: [String], default: [] },
      hi: { type: [String], default: [] },
    },
    tags: { type: [String], default: [] },
    readMinutes: { type: Number, default: 1 },
    quiz: { type: [quizQuestionSchema], default: [] },
    hasQuiz: { type: Boolean, default: false },
    publishedAt: { type: Date },
  },
  { timestamps: true },
);

export const Webinar: Model<WebinarDocument> =
  mongoose.models.Webinar ?? mongoose.model<WebinarDocument>('Webinar', webinarSchema);
