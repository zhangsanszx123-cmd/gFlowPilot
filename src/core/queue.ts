import { EventEmitter } from "node:events";
import { t } from "../i18n/index.js";
import type { FlowDriver } from "../flow/driver.js";
import { FlowPilotError } from "./errors.js";
import type { JobStore } from "./jobs.js";
import type { Logger } from "./logger.js";
import type { Job, JobError, JobStatus, QueueRequest } from "./schemas.js";

export const TERMINAL: JobStatus[] = ["done", "failed", "cancelled", "interrupted"];

export class JobQueue extends EventEmitter {
  private processing: Promise<void> | undefined;
  private stopped = false;
  private readonly active = new Set<Promise<void>>();
  private effectiveConcurrency: number;
  private tasks: (() => Promise<void>)[] = [];
  private wakeResolver: (() => void) | undefined;

  constructor(
    private readonly driver: FlowDriver,
    private readonly store: JobStore,
    private readonly logger?: Logger,
    /**
     * Called when a job ran with a successor of the configured default model, so the configuration can be
     * corrected once. Returns true when it actually wrote the file: the note on the job must not claim a change
     * that did not happen.
     */
    private readonly onModelReplaced?: (job: Job, from: string, to: string) => boolean | void,
    /** Maximum jobs in flight. The service supplies the configured value; one keeps library callers compatible. */
    private readonly concurrency = 1,
  ) {
    super();
    this.effectiveConcurrency = concurrency;
    store.recoverInterrupted();
    this.schedule();
  }

  enqueue(request: QueueRequest): Job {
    const job = this.store.create(request, this.driver.currentProfile?.());
    this.emit("job", job);
    this.schedule();
    return job;
  }

  cancel(id: string): Job {
    const job = this.store.get(id);
    if (!job) throw new FlowPilotError("job_not_found", "core.jobs.notFound", { id });
    if (job.status !== "queued") {
      throw new FlowPilotError("job_not_cancellable", "core.queue.notCancellable", {
        id,
        status: job.status,
      });
    }
    return this.change(id, { status: "cancelled", finishedAt: new Date().toISOString() });
  }

  waitFor(id: string): Promise<Job> {
    const current = this.store.get(id);
    if (!current) {
      return Promise.reject(new FlowPilotError("job_not_found", "core.jobs.notFound", { id }));
    }
    if (TERMINAL.includes(current.status)) return Promise.resolve(current);
    return new Promise((resolve) => {
      const listener = (job: Job) => {
        if (job.id === id && TERMINAL.includes(job.status)) {
          this.off("job", listener);
          resolve(job);
        }
      };
      this.on("job", listener);
    });
  }

  /**
   * Runs `fn` on the Flow page as soon as no job is using it, ahead of the jobs still queued. `queued` tells whether
   * it had to wait for a running job.
   */
  async exclusive<T>(fn: () => Promise<T>): Promise<{ value: T; queued: boolean }> {
    const queued = this.active.size > 0;
    const value = await new Promise<T>((resolve, reject) => {
      this.tasks.push(() => fn().then(resolve, reject));
      this.schedule();
    });
    return { value, queued };
  }

  /** Stops taking new jobs; resolves once the current one has finished. */
  async stop(): Promise<void> {
    this.stopped = true;
    this.wakeLoop();
    await this.processing;
    await Promise.allSettled([...this.active]);
  }

  private change(id: string, patch: Partial<Job>): Job {
    const job = this.store.update(id, patch);
    this.emit("job", job);
    return job;
  }

  private schedule(): void {
    if (this.stopped) return;
    if (this.processing) {
      this.wakeLoop();
      return;
    }
    this.processing = new Promise<void>((resolve) => setImmediate(resolve))
      .then(() => this.loop())
      .finally(() => {
        this.processing = undefined;
        if (!this.stopped && (this.tasks.length > 0 || this.nextQueued())) this.schedule();
      });
  }

  private async loop(): Promise<void> {
    while (!this.stopped) {
      if (this.tasks.length > 0) {
        // Page-wide operations (models, projects, account changes) run only after every worker is idle,
        // and ahead of generation jobs that are still queued.
        if (this.active.size > 0) {
          await Promise.allSettled([...this.active]);
          continue;
        }
        await this.tasks.shift()!();
        continue;
      }

      while (this.active.size < this.effectiveConcurrency && this.tasks.length === 0) {
        const next = this.nextQueued();
        if (!next) break;
        const running = this.runJob(next).finally(() => this.active.delete(running));
        this.active.add(running);
      }

      if (this.active.size === 0) return;
      await this.waitForJobOrWake();
    }
  }

  /** Wakes a loop that is waiting for a running job, so a newly queued job can fill an idle worker. */
  private wakeLoop(): void {
    const resolve = this.wakeResolver;
    this.wakeResolver = undefined;
    resolve?.();
  }

  private async waitForJobOrWake(): Promise<void> {
    let wake!: () => void;
    const signal = new Promise<void>((resolve) => {
      wake = resolve;
    });
    this.wakeResolver = wake;
    await Promise.race([...this.active, signal]);
    if (this.wakeResolver === wake) this.wakeResolver = undefined;
  }

  private nextQueued(): Job | undefined {
    return this.store
      .list()
      .reverse()
      .find((job) => job.status === "queued");
  }

  private async runJob(queued: Job): Promise<void> {
    const job = this.change(queued.id, {
      status: "running",
      startedAt: new Date().toISOString(),
    });
    try {
      const { results, credits, balance, modelUsed, modelReplaced } = await this.driver.run(
        job,
        (status) => {
          this.change(job.id, { status });
        },
        (spent) => {
          this.change(job.id, { credits: spent });
        },
      );
      if (modelReplaced) {
        // Tell the user what changed, and let whoever set the configuration fix it once and for all.
        const updated = this.onModelReplaced?.(job, modelReplaced.from, modelReplaced.to) === true;
        const note = updated
          ? t("core.queue.modelReplacedConfigUpdated", modelReplaced)
          : t("core.queue.modelReplaced", modelReplaced);
        this.logger?.warn("configured model replaced", { id: job.id, ...modelReplaced });
        this.change(job.id, { note });
      }
      this.change(job.id, {
        status: "done",
        results,
        credits,
        ...(modelUsed !== undefined ? { modelUsed } : {}),
        ...(balance !== undefined ? { balance } : {}),
        finishedAt: new Date().toISOString(),
      });
    } catch (err) {
      let error: JobError;
      if (err instanceof FlowPilotError) {
        error = { code: err.code, message: err.message };
        this.logger?.error("job failed", { id: job.id, code: err.code, message: err.message });
        if (err.code === "rate_limited" && this.effectiveConcurrency > 1) {
          this.effectiveConcurrency = 1;
          this.logger?.warn("Flow rate limit detected; concurrency reduced", {
            configured: this.concurrency,
            effective: this.effectiveConcurrency,
          });
        }
      } else {
        const original = err instanceof Error ? err.message : String(err);
        this.logger?.error("job failed", {
          id: job.id,
          error: err instanceof Error ? (err.stack ?? err.message) : original,
        });
        error = {
          code: "internal",
          message: t("core.error.internal"),
          detail: (original.split("\n")[0] ?? "").slice(0, 300),
        };
      }
      this.change(job.id, { status: "failed", error, finishedAt: new Date().toISOString() });
    }
  }
}
