import mongoose from "mongoose";
import { logger } from "./logger";
import { unavailable } from "./errors";

/**
 * Register every Mongoose model here. Vercel runs each API route as
 * its own serverless function, so a route that populates a reference
 * must have that model registered in ITS bundle — importing a model
 * in one route does not register it in another's. Every route calls
 * connectDB(), so registering the models in this module guarantees
 * populate() never throws MissingSchemaError. Without this, GET
 * /api/admin/articles/[id] (which populates "topic") 500'd for every
 * article on production (verified live 2026-12-03), while the list
 * endpoint — which never populates "topic" — worked fine. The same
 * gap affected the schedule + generate-status routes and every route
 * that populates "article" without importing the Article model.
 */
import "@/models/Article";
import "@/models/ArticleReference";
import "@/models/Author";
import "@/models/AutomationSettings";
import "@/models/Category";
import "@/models/GenerationLog";
import "@/models/GoogleAccount";
import "@/models/IndexingSubmission";
import "@/models/NewsletterSubscriber";
import "@/models/PublishingHistory";
import "@/models/PublishingQueue";
import "@/models/ResearchSource";
import "@/models/ScheduledJob";
import "@/models/Tag";
import "@/models/TrendingTopic";
import "@/models/User";

/**
 * Mongoose connection, cached across hot reloads (Next.js dev) and across
 * route invocations. Fails loudly and clearly when MONGODB_URI is missing
 * or unreachable — the app never silently runs without a database.
 *
 * Connection string comes from MONGODB_URI only. Atlas is the production
 * target (database `news`); a local `mongodb://localhost:27017/news`
 * works for dev.
 *
 * The URI is read from process.env on every call, never captured in a
 * module-level constant: a module-level read can be evaluated at build
 * time (when the env vars are unset) and then reused at runtime.
 */

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

declare global {
  var __mongooseCache: MongooseCache | undefined;
}

const cache: MongooseCache = global.__mongooseCache ?? { conn: null, promise: null };
global.__mongooseCache = cache;

export function dbConfigured(): boolean {
  return Boolean(process.env.MONGODB_URI);
}

export async function connectDB(): Promise<typeof mongoose> {
  if (cache.conn) return cache.conn;
  const uri = process.env.MONGODB_URI ?? "";
  if (!dbConfigured()) {
    throw unavailable(
      "MONGODB_URI is not set. Add it to .env.local (see .env.example).",
      "db_not_configured",
    );
  }
  if (!cache.promise) {
    cache.promise = mongoose
      .connect(uri, {
        serverSelectionTimeoutMS: 8000,
        maxPoolSize: 20,
        // Database name lives here, not in the URI: the Atlas URI ends
        // with `/` (no database). Keep it in exactly this one place.
        dbName: "news",
      })
      .then((m) => {
        logger.info("mongodb connected", { host: m.connection.host, db: m.connection.name });
        return m;
      })
      .catch((err: unknown) => {
        cache.promise = null;
        const message = err instanceof Error ? err.message : "unknown error";
        logger.error("mongodb connection failed", { error: message });
        throw unavailable(
          `Could not connect to MongoDB (${message}). Check MONGODB_URI.`,
          "db_unreachable",
        );
      });
  }
  cache.conn = await cache.promise;
  return cache.conn;
}
