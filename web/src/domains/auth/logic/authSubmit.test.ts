import { describe, expect, it, vi } from "vitest";
import type { CognitoFailure, CognitoResult, SignInResult } from "../api/cognito";
import { createConfirmSubmitter, type ConfirmAction, createSignInSubmitter, createSignUpSubmitter, createStepSubmitter } from "./authSubmit";

const tokens = { idToken: "i", refreshToken: "r", expiresInSeconds: 3600 };

function watch() {
  const busy: boolean[] = [];
  const problems: (CognitoFailure | null)[] = [];
  return { busy, problems, onBusy: (b: boolean) => busy.push(b), onProblem: (p: CognitoFailure | null) => problems.push(p) };
}

describe("sign in submit", () => {
  function setup(result: SignInResult, resendResult: CognitoResult = { kind: "ok" }) {
    const calls: string[] = [];
    const logIn = vi.fn(() => Promise.resolve(result));
    const resend = vi.fn((email: string) => {
      calls.push(`resend:${email}`);
      return Promise.resolve(resendResult);
    });
    const onNeedsConfirm = vi.fn((email: string) => calls.push(`confirm:${email}`));
    const w = watch();
    return { logIn, resend, onNeedsConfirm, calls, w, submit: createSignInSubmitter({ logIn, resend, onNeedsConfirm, ...w }) };
  }

  it("sends one request for a double click or double Enter in the same tick", async () => {
    const { logIn, submit } = setup({ kind: "ok", tokens });
    await Promise.all([submit("a@b.c", "pw"), submit("a@b.c", "pw")]);
    expect(logIn).toHaveBeenCalledTimes(1);
  });

  it("goes busy while in flight and back to normal after a failure, and the retry sends again", async () => {
    const { logIn, w, submit } = setup({ kind: "not-authorized" });
    await submit("a@b.c", "pw");
    expect(w.busy).toEqual([true, false]);
    expect(w.problems.at(-1)).toEqual({ kind: "not-authorized" });
    await submit("a@b.c", "pw");
    expect(logIn).toHaveBeenCalledTimes(2);
  });

  it("sends a new code, then the unconfirmed email to the code screen, without showing a failure", async () => {
    const { resend, calls, w, submit } = setup({ kind: "not-confirmed" });
    await submit("a@b.c", "pw");
    expect(resend).toHaveBeenCalledTimes(1);
    expect(calls).toEqual(["resend:a@b.c", "confirm:a@b.c"]);
    expect(w.problems).toEqual([null]);
  });

  it("stays on sign-in with the failure when the new code could not be sent", async () => {
    const { onNeedsConfirm, w, submit } = setup({ kind: "not-confirmed" }, { kind: "rate-limited" });
    await submit("a@b.c", "pw");
    expect(onNeedsConfirm).not.toHaveBeenCalled();
    expect(w.problems.at(-1)).toEqual({ kind: "rate-limited" });
    expect(w.busy).toEqual([true, false]);
  });

  it("sends one request and one new code for a double submit of an unconfirmed email", async () => {
    const { logIn, resend, submit } = setup({ kind: "not-confirmed" });
    await Promise.all([submit("a@b.c", "pw"), submit("a@b.c", "pw")]);
    expect(logIn).toHaveBeenCalledTimes(1);
    expect(resend).toHaveBeenCalledTimes(1);
  });

  it.each<SignInResult>([{ kind: "ok", tokens }, { kind: "not-authorized" }])("never sends a code for $kind", async (result) => {
    const { resend, submit } = setup(result);
    await submit("a@b.c", "pw");
    expect(resend).not.toHaveBeenCalled();
  });
});

describe("sign up submit", () => {
  function setup(result: CognitoResult) {
    const register = vi.fn(() => Promise.resolve(result));
    const onRegistered = vi.fn();
    const w = watch();
    return { register, onRegistered, w, submit: createSignUpSubmitter({ register, onRegistered, ...w }) };
  }

  it("registers once for a double click in the same tick", async () => {
    const { register, onRegistered, submit } = setup({ kind: "ok" });
    await Promise.all([submit("a@b.c", "pw"), submit("a@b.c", "pw")]);
    expect(register).toHaveBeenCalledTimes(1);
    expect(onRegistered).toHaveBeenCalledTimes(1);
  });

  it("keeps the failure inline and re-arms after it", async () => {
    const { register, w, submit } = setup({ kind: "already-registered" });
    await submit("a@b.c", "pw");
    expect(w.problems.at(-1)).toEqual({ kind: "already-registered" });
    await submit("a@b.c", "pw");
    expect(register).toHaveBeenCalledTimes(2);
  });
});

describe("confirm submit", () => {
  function setup(confirmResult: CognitoResult, resendResult: CognitoResult = { kind: "ok" }) {
    const confirm = vi.fn(() => Promise.resolve(confirmResult));
    const resend = vi.fn(() => Promise.resolve(resendResult));
    const onConfirmed = vi.fn();
    const onResent = vi.fn();
    const w = watch();
    const running: (ConfirmAction | null)[] = [];
    const onRunning = (a: ConfirmAction | null) => running.push(a);
    return { confirm, resend, onConfirmed, onResent, running, w, form: createConfirmSubmitter<[code: string]>({ confirm, resend, onConfirmed, onResent, onRunning, ...w }) };
  }

  it("reports which action is running, so only that button spins", async () => {
    const { running, form } = setup({ kind: "ok" });
    await form.submit("a@b.c", "123456");
    await form.resend("a@b.c");
    expect(running).toEqual(["submit", null, "resend", null]);
  });

  it("does not report a call the guard ignored", async () => {
    const { running, form } = setup({ kind: "ok" });
    await Promise.all([form.resend("a@b.c"), form.submit("a@b.c", "123456")]);
    expect(running).toEqual(["resend", null]);
  });

  it("confirms once for a double Enter in the same tick", async () => {
    const { confirm, onConfirmed, form } = setup({ kind: "ok" });
    await Promise.all([form.submit("a@b.c", "123456"), form.submit("a@b.c", "123456")]);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(onConfirmed).toHaveBeenCalledTimes(1);
  });

  it("sends one new code for a double tap on resend", async () => {
    const { resend, onResent, form } = setup({ kind: "ok" });
    await Promise.all([form.resend("a@b.c"), form.resend("a@b.c")]);
    expect(resend).toHaveBeenCalledTimes(1);
    expect(onResent).toHaveBeenCalledTimes(1);
  });

  it("forwards every argument after the email to confirm", async () => {
    const confirm = vi.fn(() => Promise.resolve<CognitoResult>({ kind: "ok" }));
    const w = watch();
    const form = createConfirmSubmitter<[code: string, password: string]>({ confirm, resend: vi.fn(), onConfirmed() {}, onResent() {}, onRunning() {}, ...w });
    await form.submit("a@b.c", "123456", "Casa-1234");
    expect(confirm).toHaveBeenCalledWith("a@b.c", "123456", "Casa-1234");
  });

  it("holds a submit while a resend is in flight", async () => {
    const { confirm, form } = setup({ kind: "ok" });
    await Promise.all([form.resend("a@b.c"), form.submit("a@b.c", "123456")]);
    expect(confirm).not.toHaveBeenCalled();
  });

  it("keeps a wrong code inline and re-arms", async () => {
    const { confirm, w, form } = setup({ kind: "wrong-code" });
    await form.submit("a@b.c", "000000");
    expect(w.problems.at(-1)).toEqual({ kind: "wrong-code" });
    await form.submit("a@b.c", "111111");
    expect(confirm).toHaveBeenCalledTimes(2);
  });
});

describe("step submit", () => {
  function setup(result: CognitoResult) {
    const task = vi.fn((_a: string, _b: string) => Promise.resolve(result));
    const onOk = vi.fn();
    const w = watch();
    return { task, onOk, w, submit: createStepSubmitter({ task, onOk, ...w }) };
  }

  it("sends once for a double submit in the same tick", async () => {
    const { task, onOk, submit } = setup({ kind: "ok" });
    await Promise.all([submit("a@b.c", "1"), submit("a@b.c", "1")]);
    expect(task).toHaveBeenCalledTimes(1);
    expect(onOk).toHaveBeenCalledTimes(1);
  });

  it("calls onOk with the arguments on success", async () => {
    const { onOk, w, submit } = setup({ kind: "ok" });
    await submit("a@b.c", "123");
    expect(onOk).toHaveBeenCalledWith("a@b.c", "123");
    expect(w.problems).toEqual([null]);
  });

  it("clears, then reports the failure, and re-arms the guard", async () => {
    const { task, onOk, w, submit } = setup({ kind: "wrong-code" });
    await submit("a@b.c", "1");
    expect(w.problems).toEqual([null, { kind: "wrong-code" }]);
    expect(onOk).not.toHaveBeenCalled();
    await submit("a@b.c", "1");
    expect(task).toHaveBeenCalledTimes(2);
    expect(w.busy).toEqual([true, false, true, false]);
  });
});
