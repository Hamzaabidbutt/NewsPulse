/**
 * Seed the first admin user. Usage:
 *   ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD='...' ADMIN_NAME='Admin' npm run seed:admin
 * Refuses to run if an admin already exists, and refuses weak passwords.
 * Run once after first deploy; delete or restrict afterwards.
 */
import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
import { connectDB } from "@/lib/db";
import { UserModel } from "@/models/User";
import { hashPassword, passwordPolicyError } from "@/lib/passwords";

async function main() {
  const email = (process.env.ADMIN_EMAIL ?? "").toLowerCase().trim();
  const password = process.env.ADMIN_PASSWORD ?? "";
  const name = process.env.ADMIN_NAME ?? "Admin";
  if (!email || !password) {
    console.error("Set ADMIN_EMAIL and ADMIN_PASSWORD environment variables.");
    process.exit(1);
  }
  const policyError = passwordPolicyError(password);
  if (policyError) {
    console.error(`Password rejected: ${policyError}`);
    process.exit(1);
  }
  await connectDB();
  const existingAdmin = await UserModel.findOne({ role: "admin" }).lean();
  if (existingAdmin) {
    console.error(`An admin already exists (${existingAdmin.email}). Refusing to create another.`);
    process.exit(1);
  }
  const existingUser = await UserModel.findOne({ email }).lean();
  if (existingUser) {
    console.error(`A user with email ${email} already exists.`);
    process.exit(1);
  }
  const user = await UserModel.create({
    name,
    email,
    passwordHash: await hashPassword(password),
    role: "admin",
    isActive: true,
  });
  console.log(`Admin created: ${user.email} (id ${String(user._id)})`);
  process.exit(0);
}

void main();
