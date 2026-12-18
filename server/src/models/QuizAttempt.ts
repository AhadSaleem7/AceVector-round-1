import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';

export interface AttemptAnswerSubdoc {
  questionId: string;
  selectedIndex: number;
  correct: boolean;
  topic: string;
}

export interface QuizAttemptDocument extends Document {
  userId: Types.ObjectId;
  courseId: Types.ObjectId;
  webinarId: Types.ObjectId;
  answers: AttemptAnswerSubdoc[];
  scorePct: number;
  passed: boolean;
  durationSec?: number;
  createdAt: Date;
  updatedAt: Date;
}

const attemptAnswerSchema = new Schema<AttemptAnswerSubdoc>(
  {
    questionId: { type: String, required: true },
    selectedIndex: { type: Number, required: true },
    correct: { type: Boolean, required: true },
    topic: { type: String, required: true },
  },
  { _id: false },
);

const quizAttemptSchema = new Schema<QuizAttemptDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    courseId: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    webinarId: { type: Schema.Types.ObjectId, ref: 'Webinar', required: true },
    answers: { type: [attemptAnswerSchema], required: true },
    scorePct: { type: Number, required: true },
    passed: { type: Boolean, required: true },
    durationSec: { type: Number },
  },
  { timestamps: true },
);

quizAttemptSchema.index({ userId: 1, courseId: 1, webinarId: 1 });

export const QuizAttempt: Model<QuizAttemptDocument> =
  mongoose.models.QuizAttempt ??
  mongoose.model<QuizAttemptDocument>('QuizAttempt', quizAttemptSchema);
