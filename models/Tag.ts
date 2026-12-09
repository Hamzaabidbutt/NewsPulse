import mongoose, { Schema, type Document, type Model } from "mongoose";

export interface ITag extends Document {
  name: string;
  slug: string;
  createdAt: Date;
  updatedAt: Date;
}

const TagSchema = new Schema<ITag>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
  },
  { timestamps: true },
);

export const TagModel: Model<ITag> = mongoose.models.Tag ?? mongoose.model<ITag>("Tag", TagSchema);
