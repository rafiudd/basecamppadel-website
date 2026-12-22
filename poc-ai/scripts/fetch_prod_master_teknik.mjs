#!/usr/bin/env node
/**
 * Strictly READ-ONLY export of Master Teknik (`coaching_skills`), venues, and sample events
 * from Basecamp Padel PROD MongoDB.
 * ZERO writes, updates, or index changes are performed.
 */
import fs from "node:fs";
import path from "node:path";
import { MongoClient } from "mongodb";

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("MONGODB_URI is required");
  }
  const dbName = process.env.MONGODB_DB_PROD || "PROD";
  const client = new MongoClient(uri, {
    readPreference: "secondaryPreferred",
    maxPoolSize: 2,
  });

  try {
    await client.connect();
    const db = client.db(dbName);

    const skills = await db
      .collection("coaching_skills")
      .find({ active: true })
      .sort({ sort_order: 1 })
      .project({ _id: 0, id: 1, type: 1, category: 1, name: 1, sort_order: 1, active: 1 })
      .toArray();

    const venues = await db
      .collection("venues")
      .find({})
      .project({ _id: 0, id: 1, name: 1, active: 1 })
      .toArray();

    const courts = await db
      .collection("courts")
      .find({})
      .project({ _id: 0, id: 1, name: 1, venue_id: 1 })
      .toArray();

    const recentBattleEvents = await db
      .collection("events")
      .find({ title: { $regex: /Battle|Padel Hubz/i } })
      .sort({ event_date: -1 })
      .limit(10)
      .project({ _id: 0, id: 1, slug: 1, title: 1, type: 1, event_date: 1, venue: 1, court: 1, status: 1 })
      .toArray();

    const out = {
      exportedAt: new Date().toISOString(),
      sourceDb: dbName,
      readOnlyVerified: true,
      counts: {
        totalActiveSkills: skills.length,
        teknik: skills.filter((s) => s.type === "teknik").length,
        in_game: skills.filter((s) => s.type === "in_game").length,
        venues: venues.length,
        courts: courts.length,
      },
      skills,
      venues,
      courts,
      recentBattleEvents,
    };

    const outPath = path.resolve("poc-ai/configs/master_teknik_prod.json");
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(out, null, 2) + "\n");
    console.log(`Exported ${skills.length} active Master Teknik skills from ${dbName} -> ${outPath}`);
    console.log("Recent matching events:", recentBattleEvents.map((e) => `${e.event_date} | ${e.title} (${e.venue || "-"})`));
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
