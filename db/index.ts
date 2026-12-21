import { env } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./schema";

export function getDb() {
  if (!env.DB) {
    throw new Error(
      "The offline database is unavailable. Configure the DB binding before importing archived orders."
    );
  }

  return drizzle(env.DB, { schema });
}
