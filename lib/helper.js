// Runs slow work, such as making speech, in a program of its own so the game never waits for it.
// The program starts the first time it is needed, and again if it ever stops.
import { fork } from 'node:child_process';

export class Helper {
  #child = null;
  #waiting = new Map();
  #next = 1;

  constructor(file, name) {
    Object.assign(this, { file, name });
  }

  #start() {
    if (this.#child) return this.#child;
    const child = fork(this.file, { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
    const gone = () => {
      if (this.#child !== child) return;
      this.#child = null;
      for (const { fail } of this.#waiting.values()) fail(new Error(`The ${this.name} program stopped.`));
      this.#waiting.clear();
    };
    child.on('message', ({ id, answer, problem }) => {
      const job = this.#waiting.get(id);
      this.#waiting.delete(id);
      if (problem) job?.fail(new Error(problem));
      else job?.done(answer);
    });
    child.on('exit', gone);
    child.on('error', gone);
    return (this.#child = child);
  }

  ask(job, signal) {
    const child = this.#start();
    const id = this.#next++;
    return new Promise((done, fail) => {
      this.#waiting.set(id, { done, fail });
      child.send({ id, ...job });
      // Nobody wants it any more, so do not bother if it has not been started.
      signal?.addEventListener('abort', () => {
        if (this.#waiting.delete(id) && child.connected) child.send({ id, cancel: true });
        fail(new Error('stopped'));
      });
    });
  }

  stop() {
    this.#child?.kill();
  }
}
