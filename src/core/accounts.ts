import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { configDir, dataDir } from "./paths.js";

export const ProfileName = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/);
export const Accounts = z.object({ active: ProfileName, profiles: z.array(ProfileName) });
export type Accounts = z.infer<typeof Accounts>;

/** Local profile labels only; never stores Google credentials or email addresses. */
export class AccountStore {
  constructor(private readonly config = configDir(), private readonly data = dataDir()) {}

  active(): string {
    try {
      return ProfileName.parse(JSON.parse(fs.readFileSync(path.join(this.config, "account.json"), "utf8")).active);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return "default";
      throw error;
    }
  }

  list(): Accounts {
    const profiles = new Set(["default", this.active()]);
    try {
      for (const entry of fs.readdirSync(path.join(this.data, "profiles"), { withFileTypes: true })) {
        if (entry.isDirectory() && !entry.isSymbolicLink() && ProfileName.safeParse(entry.name).success) profiles.add(entry.name);
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    return { active: this.active(), profiles: [...profiles].sort() };
  }

  select(name: string): void {
    ProfileName.parse(name);
    fs.mkdirSync(this.config, { recursive: true });
    const file = path.join(this.config, "account.json");
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ active: name }));
    fs.renameSync(tmp, file);
  }
}
