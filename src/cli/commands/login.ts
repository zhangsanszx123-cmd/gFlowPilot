import { FlowPilotError } from "../../core/errors.js";
import { AccountStore, ProfileName } from "../../core/accounts.js";
import type { Command } from "commander";
import { BrowserSession } from "../../browser/session.js";
import { t } from "../../i18n/index.js";
import { newClient, show, type Ctx, type JsonOpt } from "../context.js";
import { stopEverything } from "../service-control.js";

export function registerLogin(program: Command, ctx: Ctx): void {
  program
    .command("login")
    .description(t("cli.login.description"))
    .option("--profile <name>", t("cli.login.profileOption"))
    .option("--json", t("cli.jsonOption"))
    .action(async (opts: JsonOpt & { profile?: string }, cmd: Command) => {
      const profile = ProfileName.parse(opts.profile ?? new AccountStore().active());
      const client = newClient(cmd);
      const jobs = await client.listJobs().catch(error => {
        if (error instanceof FlowPilotError && error.code === "service_unreachable") return [];
        throw error;
      });
      if (Array.isArray(jobs) && jobs.some(job => ["queued", "running", "downloading"].includes(job.status))) {
        throw new FlowPilotError("job_running", "flow.driver.jobRunning");
      }
      await stopEverything(client, ctx.stopDeps);
      const openLogin =
        ctx.openLogin ??
        ((profile?: string) => new BrowserSession({ profile, headed: true }).openLogin());
      const profileDir = await openLogin(profile);
      show(opts, { profileDir }, () => t("cli.login.instructions", { dir: profileDir }));
    });
}
