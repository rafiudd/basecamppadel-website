import { getDb } from "@/lib/mongodb";

/**
 * Names of the people who can be PIC of an event task: active admin and score-keeper accounts, plus
 * active coaches. Sorted and de-duplicated by name (a coach with an admin login appears once).
 */
export async function loadStaffNames(): Promise<string[]> {
  const db = await getDb();
  const [accounts, coaches] = await Promise.all([
    db.collection("admin_users").find({ role: { $in: ["admin", "scorekeeper"] }, active: { $ne: false } }).toArray(),
    db.collection("coaches").find({ active: { $ne: false } }, { projection: { name: 1 } }).toArray(),
  ]);

  const userIds = accounts.map((a) => String(a.user_id || a._id));
  const authUsers = userIds.length
    ? await db
        .collection("auth_users")
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- ids are strings here, not ObjectIds
        .find({ $or: [{ id: { $in: userIds } }, { _id: { $in: userIds } }] } as any, { projection: { id: 1, email: 1, raw_user_meta_data: 1 } })
        .toArray()
    : [];
  const authById = new Map(authUsers.flatMap((u) => [[String(u.id), u], [String(u._id), u]] as const));

  const names = [
    ...accounts.map((a) => {
      const auth = authById.get(String(a.user_id || a._id));
      return String(a.name || auth?.raw_user_meta_data?.name || auth?.email?.split("@")[0] || "");
    }),
    ...coaches.map((c) => String(c.name ?? "")),
  ];

  const seen = new Map<string, string>();
  for (const n of names.map((n) => n.trim()).filter(Boolean)) {
    if (!seen.has(n.toLowerCase())) seen.set(n.toLowerCase(), n);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, "id"));
}
