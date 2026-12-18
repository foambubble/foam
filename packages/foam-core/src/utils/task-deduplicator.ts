/**
 * When multiple calls are made while a task is running, subsequent calls
 * wait for and receive the result of the already-running task instead of
 * starting a new one.
 */
export class TaskDeduplicator<T> {
  private runningTask: Promise<T> | null = null;

  /**
   * `onDuplicate` is called when `task` is not started because another one
   * is running.
   */
  async run(task: () => Promise<T>, onDuplicate?: () => void): Promise<T> {
    if (this.runningTask) {
      onDuplicate?.();
      return await this.runningTask;
    }

    this.runningTask = task();

    try {
      return await this.runningTask;
    } finally {
      this.runningTask = null;
    }
  }

  isRunning(): boolean {
    return this.runningTask !== null;
  }

  clear(): void {
    this.runningTask = null;
  }
}
