import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';
import type { SyncStatus } from '@acevector/shared';

export interface SourceDocument extends Document {
  name: string;
  driveFolderId: string;
  createdBy: Types.ObjectId;
  lastSyncedAt?: Date;
  lastSyncStatus?: SyncStatus;
  createdAt: Date;
  updatedAt: Date;
}

const sourceSchema = new Schema<SourceDocument>(
  {
    name: { type: String, required: true, trim: true },
    driveFolderId: { type: String, required: true, unique: true, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    lastSyncedAt: { type: Date },
    lastSyncStatus: { type: String, enum: ['completed', 'partial', 'failed'] },
  },
  { timestamps: true },
);

export const Source: Model<SourceDocument> =
  mongoose.models.Source ?? mongoose.model<SourceDocument>('Source', sourceSchema);
