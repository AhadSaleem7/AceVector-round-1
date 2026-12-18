import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';

export interface CourseDocument extends Document {
  title: string;
  description?: string;
  webinarIds: Types.ObjectId[];
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const courseSchema = new Schema<CourseDocument>(
  {
    title: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    webinarIds: [{ type: Schema.Types.ObjectId, ref: 'Webinar' }],
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

export const Course: Model<CourseDocument> =
  mongoose.models.Course ?? mongoose.model<CourseDocument>('Course', courseSchema);
