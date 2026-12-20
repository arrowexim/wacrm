import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const migrationsDir = join(process.cwd(), "supabase", "migrations");
const file = readdirSync(migrationsDir).find((n) =>
  n.endsWith("_delete_user_handles_owned_accounts.sql"),
);
const sql = file ? readFileSync(join(migrationsDir, file), "utf8") : "";

describe("deleting a login that owns a workspace", () => {
  it("has a migration for it", () => {
    expect(file).toBeDefined();
  });

  it("runs before the auth.users row is removed", () => {
    expect(sql).toMatch(/BEFORE DELETE ON auth\.users/);
    expect(sql).toMatch(/RETURN OLD;/);
  });

  it("hands the workspace to another member, admins first", () => {
    expect(sql).toMatch(/p\.user_id <> OLD\.id/);
    expect(sql).toMatch(/WHEN 'admin' THEN 0/);
    expect(sql).toMatch(/SET account_role = 'owner'/);
    expect(sql).toMatch(/SET owner_user_id = v_successor/);
  });

  it("deletes the workspace only when no one else is in it", () => {
    expect(sql).toMatch(/ELSE\s+DELETE FROM public\.accounts WHERE id = v_account_id;/);
  });

  it("is idempotent and runs with owner rights", () => {
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION public\.handle_owner_user_delete/);
    expect(sql).toMatch(/DROP TRIGGER IF EXISTS handle_owner_user_delete ON auth\.users/);
    expect(sql).toMatch(/SECURITY DEFINER/);
    expect(sql).toMatch(/OWNER TO postgres/);
  });
});
