import { pool } from "../lib/db";
import { readFileSync } from "node:fs";
async function run() {
  if (!process.argv.includes("--apply"))
    throw Error("Use --apply on an empty or existing Studio database");
  const db = pool();
  try {
    await db.query(readFileSync("scripts/schema.sql", "utf8"));
    console.log("Studio schema ready");
  } finally {
    await db.end();
  }
}
run().catch(() => {
  console.error(
    "Could not initialize Studio. Check the dedicated connection and --apply.",
  );
  process.exitCode = 1;
});
