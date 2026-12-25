import { createContext } from "react";
import type { MessageKey } from "../i18n";
import type { ToastRequest } from "../ui/toastQueue";
import type { SendResult } from "./pendingWrite";

/** A write the screen shows as done at once and the provider holds until it is sent (ADR 0029). */
export interface UndoableWrite {
  /** Names the data `apply` is for (for example `dayplan`), so a screen overlays only its own writes. */
  scope: string;
  /** Names what the write is about (such as `done:<taskId>`), so a row can tell it is the one held and offer Desfazer itself. */
  key?: string;
  /** The toast's words: what was done. */
  titleKey: MessageKey;
  titleParams?: Record<string, string | number>;
  /** Pure: the data as it looks once the write has happened. Restoring is dropping it; the cache stays the server's truth. */
  apply(data: unknown): unknown;
  /** Sends the request and, when the server answers, writes its answer into the cache. Never throws; a throw is `failedKey`. */
  send(options: { keepalive: boolean }): Promise<SendResult>;
  /** Says a failed send, when `send` threw. */
  failedKey: MessageKey;
  /** Epoch ms by which the held request is sent even with its toast open; absent when arriving late changes nothing. */
  sendBy?: number;
  /** The delete is final and no screen restores it, so its toast has no time limit: only the other triggers send it. */
  untimed?: true;
  /** Runs after the server answered 409, so the screen reads the plan again. */
  refresh?(): void;
}

export interface HeldWrite extends UndoableWrite {
  id: number;
}

export interface Undo {
  /** The writes shown as done and not yet answered: the held one and those being sent. */
  pending: readonly HeldWrite[];
  /** The one write not yet sent, which Desfazer can still drop; the ones in `pending` that are being sent cannot be undone. */
  held: HeldWrite | null;
  /** Desfazer from outside the toast: drops the held write `id` and closes its toast. A write already sent is left alone. */
  undo(id: number): void;
  start(write: UndoableWrite): void;
  /** Sends the held write now and resolves when every send has ended; undefined when none is running. For sign-out. */
  flush(): Promise<void> | undefined;
  /**
   * A change that is written back starts: sends the held write, and returns what shows the change's toast once it is
   * saved. That toast closes after 3s or when the Resident leaves the screen, and is not shown if they already left.
   */
  change(): (saved: ToastRequest) => void;
}

export const UndoContext = createContext<Undo | null>(null);
