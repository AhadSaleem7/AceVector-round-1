import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';

export interface EnrollmentDocument extends Document {
  userId: Types.ObjectId;
  courseId: Types.ObjectId;
  assignedBy: Types.ObjectId;
  dueDate?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const enrollmentSchema = new Schema<EnrollmentDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    courseId: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    assignedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    dueDate: { type: Date },
  },
  { timestamps: true },
);

enrollmentSchema.index({ userId: 1, courseId: 1 }, { unique: true });

export const Enrollment: Model<EnrollmentDocument> =
  mongoose.models.Enrollment ??
  mongoose.model<EnrollmentDocument>('Enrollment', enrollmentSchema);
