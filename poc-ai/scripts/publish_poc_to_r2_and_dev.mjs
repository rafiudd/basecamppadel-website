#!/usr/bin/env node
/**
 * Publishes Basecamp AI PoC media to Cloudflare R2 (`poc-ai/`) and seeds the structured
 * AI analytics collections (`ai_sessions`, `ai_matches`, `ai_player_stats`) + 1 finished
 * PoC event into MongoDB `DEV` ONLY.
 *
 * SAFETY GUARD: Explicitly refuses to write if the resolved database name is PROD.
 */
import fs from "node:fs";
import path from "node:path";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { MongoClient } from "mongodb";

function requireEnv(name) {
  const val = process.env[name]?.trim();
  if (!val) throw new Error(`Missing required env var: ${name}`);
  return val;
}

async function uploadToR2(s3, bucket, publicBase, localPath, r2Key, contentType) {
  const body = fs.readFileSync(localPath);
  await s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: r2Key,
      Body: body,
      ContentType: contentType,
      CacheControl: "public, max-age=31536000, immutable",
    }),
  );
  const url = `${publicBase}/${r2Key}`;
  const mb = (body.length / (1024 * 1024)).toFixed(2);
  console.log(`Uploaded ${localPath} (${mb} MB) -> ${url}`);
  return url;
}

async function main() {
  const accountId = requireEnv("R2_ACCOUNT_ID");
  const accessKeyId = requireEnv("R2_ACCESS_KEY_ID");
  const secretAccessKey = requireEnv("R2_SECRET_ACCESS_KEY");
  const bucket = requireEnv("R2_BUCKET");
  const publicBase = requireEnv("NEXT_PUBLIC_R2_PUBLIC_URL").replace(/\/+$/, "");
  const mongoUri = requireEnv("MONGODB_URI");
  const devDbName = (process.env.MONGODB_DB_DEV || "DEV").trim();

  if (devDbName.toUpperCase() === "PROD" || devDbName === process.env.MONGODB_DB_PROD) {
    throw new Error(`SAFETY ABORT: Refusing to write to PROD database (${devDbName})`);
  }

  const s3 = new S3Client({
    region: "auto",
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId, secretAccessKey },
  });

  // 1. Upload videos and thumbnails to R2 using keys accepted by workers/storage regex:
  //    ^(players|avatars/<uuid>|classes/(photos|videos))/<uuid>.(jpg|mp4)$
  const trackingUrl = await uploadToR2(
    s3,
    bucket,
    publicBase,
    path.resolve("public/poc-ai/match_tracking.mp4"),
    "classes/videos/a1000000-0000-4000-8000-000000000001.mp4",
    "video/mp4",
  );
  const radar2dUrl = await uploadToR2(
    s3,
    bucket,
    publicBase,
    path.resolve("public/poc-ai/match_2d.mp4"),
    "classes/videos/a1000000-0000-4000-8000-000000000002.mp4",
    "video/mp4",
  );

  const thumbsDir = path.resolve("public/poc-ai/thumbs");
  const thumbUrlMap = {};
  if (fs.existsSync(thumbsDir)) {
    const files = fs.readdirSync(thumbsDir).filter((f) => f.endsWith(".jpg")).sort();
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const suffix = String(101 + i).padStart(4, "0");
      const url = await uploadToR2(
        s3,
        bucket,
        publicBase,
        path.join(thumbsDir, file),
        `classes/photos/a1000000-0000-4000-8000-00000000${suffix}.jpg`,
        "image/jpeg",
      );
      thumbUrlMap[`/poc-ai/thumbs/${file}`] = url;
    }
  }

  // 2. Patch local JSON artifact so R2 URLs are canonical everywhere
  const jsonPath = path.resolve("src/data/poc-ai-result.json");
  const payload = JSON.parse(fs.readFileSync(jsonPath, "utf-8"));
  const mapThumb = (u, idx) => {
    if (u && thumbUrlMap[u]) return thumbUrlMap[u];
    const fallbackKey = `/poc-ai/thumbs/clip_${String(idx + 1).padStart(2, "0")}.jpg`;
    return thumbUrlMap[fallbackKey] ?? u;
  };

  payload.uiContract.match.videoUrl = trackingUrl;
  payload.uiContract.match.video2dUrl = radar2dUrl;
  payload.uiContract.match.highlightUrl = trackingUrl;
  for (let i = 0; i < (payload.uiContract.playerStats.clips ?? []).length; i++) {
    const c = payload.uiContract.playerStats.clips[i];
    c.thumbnailUrl = mapThumb(c.thumbnailUrl, i);
  }
  for (let i = 0; i < (payload.uiContract.hub.clips ?? []).length; i++) {
    const c = payload.uiContract.hub.clips[i];
    c.thumbnailUrl = mapThumb(c.thumbnailUrl, i);
  }
  payload.r2Assets = {
    trackingVideoUrl: trackingUrl,
    radar2dVideoUrl: radar2dUrl,
    thumbnailCount: Object.keys(thumbUrlMap).length,
    uploadedAt: new Date().toISOString(),
  };
  fs.writeFileSync(jsonPath, JSON.stringify(payload, null, 2) + "\n");
  console.log(`Updated ${jsonPath} with R2 public URLs`);

  // 3. Seed MongoDB DEV (3 structured AI collections + 1 finished PoC event)
  const client = new MongoClient(mongoUri);
  try {
    await client.connect();
    const db = client.db(devDbName);
    console.log(`Connected to MongoDB DEV database: ${devDbName}`);

    const venueDoc = await db.collection("venues").findOne({ name: { $regex: /Padel Hubz/i } });
    const courtDoc = venueDoc
      ? await db.collection("courts").findOne({ venue_id: venueDoc.id, name: { $regex: /2/ } })
      : null;

    const eventId = "poc-event-padel-hubz-c2";
    const eventSlug = "poc-basecamp-battle-padel-hubz-c2";
    const sessionId = "poc-session-1";
    const matchId = "poc-M1";
    const nowIso = new Date().toISOString();

    // 3a. Upsert 1 finished PoC event in DEV.events
    await db.collection("events").updateOne(
      { _id: eventId },
      {
        $set: {
          id: eventId,
          slug: eventSlug,
          type: "kompetisi",
          title: "Basecamp Padel Battle At Padel Hubz C2",
          description:
            "Rekaman 1 match tunggal (menit 29:50–39:45) dari stream YouTube @Basecamppadelid yang dianalisis dengan Basecamp Video Analytics PoC (Master Teknik PROD + Gemini API).",
          event_date: "2026-11-14",
          start_time: "20:00:00",
          venue_id: venueDoc?.id ?? null,
          court_ids: courtDoc?.id ? [courtDoc.id] : [],
          price: "",
          whatsapp_url: null,
          num_teams: 2,
          num_groups: 1,
          advance_per_group: 1,
          ko_start: "final",
          match_minutes: 10,
          published: true,
          status: "finished",
          bracket_generated: false,
          bracket_stale: false,
          court_stream_urls: {
            "Court 2": payload.sourceVideo.youtubeUrl,
          },
          updated_at: nowIso,
        },
        $setOnInsert: {
          created_at: nowIso,
        },
      },
      { upsert: true },
    );

    const sessionMatch = payload.uiContract.session.matches[0];
    const matchDetail = payload.uiContract.match;

    // 3b. Upsert DEV.ai_sessions
    await db.collection("ai_sessions").updateOne(
      { _id: sessionId },
      {
        $set: {
          id: sessionId,
          event_id: eventId,
          event_slug: eventSlug,
          date: "2026-11-14",
          kind: "kompetisi",
          title: "Basecamp Padel Battle (PoC AI Real Video)",
          venue: "Padel Hubz",
          court: "Court 2",
          meta: "Court 2 · 1 match dianalisis (09:55)",
          scores: [sessionMatch.score],
          ready: true,
          price_per_player: payload.uiContract.session.pricePerPlayer,
          price_per_session: payload.uiContract.session.pricePerSession,
          source_video: payload.sourceVideo,
          clips: payload.uiContract.hub.clips.map((c) => ({
            ...c,
            href: `/match/${matchId}`,
          })),
          updated_at: nowIso,
        },
        $setOnInsert: { created_at: nowIso },
      },
      { upsert: true },
    );

    // 3c. Upsert DEV.ai_matches
    await db.collection("ai_matches").updateOne(
      { _id: matchId },
      {
        $set: {
          id: matchId,
          session_id: sessionId,
          event_id: eventId,
          event_slug: eventSlug,
          label: sessionMatch.label,
          display_label: matchDetail.label,
          score: sessionMatch.score,
          event: {
            title: "Basecamp Padel Battle At Padel Hubz C2",
            date: "2026-11-14",
            href: `/jadwal/${eventSlug}?tab=rekaman`,
          },
          venue: matchDetail.venue,
          time_range: matchDetail.timeRange,
          team_a: matchDetail.teamA,
          team_b: matchDetail.teamB,
          sets: matchDetail.sets,
          video_url: trackingUrl,
          video_2d_url: radar2dUrl,
          highlight_url: trackingUrl,
          players: sessionMatch.players,
          compare: sessionMatch.compare,
          stats: matchDetail.stats,
          summary_totals: matchDetail.summaryTotals ?? null,
          team_heatmaps: matchDetail.teamHeatmaps ?? null,
          score_info: payload.score ?? null,
          moments: matchDetail.moments,
          featured_me: matchDetail.me,
          gemini_analysis: payload.geminiAnalysis,
          master_teknik_source: payload.masterTeknikSource,
          benchmarks: payload.benchmarks,
          updated_at: nowIso,
        },
        $setOnInsert: { created_at: nowIso },
      },
      { upsert: true },
    );

    // 3d. Upsert DEV.ai_player_stats
    await db.collection("ai_player_stats").updateOne(
      { _id: "poc-featured" },
      {
        $set: {
          id: "poc-featured",
          player_id: "demo-player",
          is_poc_featured: true,
          slot_index: 0,
          match_id: matchId,
          match_count: payload.uiContract.playerStats.matchCount,
          form: payload.uiContract.playerStats.form.map((f) => ({
            ...f,
            href: `/match/${matchId}`,
          })),
          shots_over_matches: payload.uiContract.playerStats.shotsOverMatches,
          shots: payload.uiContract.playerStats.shots,
          point_efficiency: payload.uiContract.playerStats.pointEfficiency ?? null,
          area: payload.uiContract.playerStats.area,
          clips: payload.uiContract.playerStats.clips.map((c) => ({
            ...c,
            href: `/match/${matchId}`,
          })),
          total_clips: payload.uiContract.playerStats.totalClips,
          clips_href: `/match/${matchId}`,
          my_matches: payload.uiContract.myMatches.map((m) => ({
            ...m,
            href: `/match/${matchId}`,
          })),
          updated_at: nowIso,
        },
        $setOnInsert: { created_at: nowIso },
      },
      { upsert: true },
    );

    // Indexes on DEV AI collections
    await db.collection("ai_sessions").createIndex({ event_id: 1 });
    await db.collection("ai_sessions").createIndex({ event_slug: 1 });
    await db.collection("ai_sessions").createIndex({ date: -1 });
    await db.collection("ai_matches").createIndex({ session_id: 1 });
    await db.collection("ai_matches").createIndex({ event_id: 1 });
    await db.collection("ai_player_stats").createIndex({ player_id: 1 });

    console.log("Seeded MongoDB DEV successfully:");
    console.log("  DEV.events ->", eventSlug);
    console.log("  DEV.ai_sessions ->", await db.collection("ai_sessions").countDocuments());
    console.log("  DEV.ai_matches ->", await db.collection("ai_matches").countDocuments());
    console.log("  DEV.ai_player_stats ->", await db.collection("ai_player_stats").countDocuments());
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
