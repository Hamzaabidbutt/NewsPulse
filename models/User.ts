import mongoose, { Schema, type Document, type Model } from "mongoose";

export type UserRole = "admin" | "editor";

export interface IUser extends Document {
  name: string;
  email: string;
  /** bcrypt hash. select: false — never returned by default queries. */
  passwordHash: string;
  role: UserRole;
  isActive: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ["admin", "editor"], default: "editor", index: true },
    isActive: { type: Boolean, default: true },
    lastLoginAt: { type: Date, default: null },
  },
  { timestamps: true },
);

/** Never serialize the password hash, even if a query selected it. */
UserSchema.set("toJSON", {
  transform: (_doc, ret) => {
    const safe = { ...(ret as unknown as Record<string, unknown>) };
    delete safe.passwordHash;
    return safe;
  },
});

export const UserModel: Model<IUser> =
  mongoose.models.User ?? mongoose.model<IUser>("User", UserSchema);
