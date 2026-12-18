import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';

export interface ChunkDocument extends Document {
  webinarId: Types.ObjectId;
  idx: number;
  text: string;
  embedding: number[];
  createdAt: Date;
  updatedAt: Date;
}

const chunkSchema = new Schema<ChunkDocument>(
  {
    webinarId: { type: Schema.Types.ObjectId, ref: 'Webinar', required: true, index: true },
    idx: { type: Number, required: true },
    text: { type: String, required: true },
    embedding: { type: [Number], required: true },
  },
  { timestamps: true },
);

export const Chunk: Model<ChunkDocument> =
  mongoose.models.Chunk ?? mongoose.model<ChunkDocument>('Chunk', chunkSchema);
