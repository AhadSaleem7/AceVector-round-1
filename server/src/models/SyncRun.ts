import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';
import type { SyncRunStatus, SyncStepName } from '@acevector/shared';

export interface SyncStepSubdoc {
  driveFileId: string;
  fileName: string;
  step: SyncStepName;
  status: 'ok' | 'error' | 'skipped';
  ms: number;
  error?: string;
}

export interface SyncRunDocument extends Document {
  sourceId: Types.ObjectId;
  trigger: 'manual' | 'schedule' | 'startup';
  status: SyncRunStatus;
  startedAt: Date;
  finishedAt?: Date;
  counts: {
    found: number;
    processed: number;
    skipped: number;
    failed: number;
  };
  steps: SyncStepSubdoc[];
  createdAt: Date;
  updatedAt: Date;
}

const syncStepSchema = new Schema<SyncStepSubdoc>(
  {
    driveFileId: { type: String, required: true },
    fileName: { type: String, required: true },
    step: {
      type: String,
      enum: ['fetch', 'extract', 'summarise', 'quiz', 'embed', 'publish'],
      required: true,
    },
    status: { type: String, enum: ['ok', 'error', 'skipped'], required: true },
    ms: { type: Number, required: true },
    error: { type: String },
  },
  { _id: false },
);

const syncRunSchema = new Schema<SyncRunDocument>(
  {
    sourceId: { type: Schema.Types.ObjectId, ref: 'Source', required: true, index: true },
    trigger: { type: String, enum: ['manual', 'schedule', 'startup'], required: true },
    status: {
      type: String,
      enum: ['running', 'completed', 'partial', 'failed'],
      required: true,
      default: 'running',
    },
    startedAt: { type: Date, required: true, default: () => new Date() },
    finishedAt: { type: Date },
    counts: {
      found: { type: Number, default: 0 },
      processed: { type: Number, default: 0 },
      skipped: { type: Number, default: 0 },
      failed: { type: Number, default: 0 },
    },
    steps: { type: [syncStepSchema], default: [] },
  },
  { timestamps: true },
);

export const SyncRun: Model<SyncRunDocument> =
  mongoose.models.SyncRun ?? mongoose.model<SyncRunDocument>('SyncRun', syncRunSchema);
