import type { FieldCodes, Home, HomeSettings, UpdateHomeResult } from "../api/api";
import type { MessageKey } from "../../../shared/i18n";
import type { UndoableChange } from "../../../shared/undo/useUndoable";
import { fieldErrorKey } from "./fieldErrors";
import { SETTINGS_FAILURE_KEY } from "./failureMessages";

interface Deps {
  /** `PUT /home`, which takes every field (name, timezone, Allocation time) every time: the name is sent again because leaving it out clears it. */
  update(settings: HomeSettings): Promise<UpdateHomeResult>;
  /** Puts a Home in the cache: what the screen shows. */
  show(home: Home): void;
  /** The Home on screen is no longer the caller's: read the real one. */
  moved(): void;
}

/** What the screen reads once the send is over: the Sheet closes on `ok` and `moved`, and stays open on `invalid` (each error on its field) or `failed`. */
export interface SettingsChange extends UndoableChange {
  readonly outcome: "pending" | "ok" | "moved" | "invalid" | "failed";
  /** The API's code per field when the outcome is `invalid`. */
  readonly fields: FieldCodes;
}

/**
 * One save of the Home settings form, sent at once, with Desfazer writing the old values back. `previous` is the
 * whole Home as it was when the form was saved and `values` the whole form, so both writes send every field (name,
 * timezone, Allocation time; an omitted name would clear it): `PUT /home` replaces the whole resource, so Desfazer
 * restores exactly the state the Toast describes (and also any change made since; in practice the next save replaces
 * this Toast). A refusal with field codes is `invalid`: the Sheet shows them on their fields, so no Toast repeats them.
 */
export function settingsChange(previous: Home, values: HomeSettings, { update, show, moved }: Deps): SettingsChange {
  const next: Home = { ...previous, ...values, name: values.name ?? previous.name };
  const settingsOf = ({ name, timezone, allocationTime }: Home): HomeSettings => ({ name, timezone, allocationTime });
  let refusal: MessageKey = SETTINGS_FAILURE_KEY.error;
  let outcome: SettingsChange["outcome"] = "pending";
  let fields: FieldCodes = {};
  // Once true, `previous` is not the caller's Home, so nothing puts it back on screen.
  let gone = false;
  const write = async (settings: HomeSettings, forward: boolean) => {
    const result = await update(settings);
    if (result.kind === "ok") {
      show(result.home);
      if (forward) outcome = "ok";
    } else if (result.kind === "moved" || result.kind === "none") {
      gone = true;
      refusal = "home.moved";
      if (forward) outcome = "moved";
      moved();
    } else if (result.kind === "invalid") {
      const [[name, code] = ["", ""]] = Object.entries(result.fields);
      refusal = fieldErrorKey(name, code);
      if (forward) {
        outcome = "invalid";
        fields = result.fields;
      }
    } else {
      refusal = SETTINGS_FAILURE_KEY[result.kind];
      if (forward) outcome = "failed";
    }
    return result;
  };
  return {
    key: "home-settings",
    titleKey: "home.settings.undo.saved",
    get failedKey() {
      return refusal;
    },
    get failedQuietly() {
      return outcome === "invalid";
    },
    get outcome() {
      return outcome;
    },
    get fields() {
      return fields;
    },
    apply: () => show(next),
    revert: () => {
      if (!gone) show(previous);
    },
    send: () => write(settingsOf(next), true),
    sendRevert: () => write(settingsOf(previous), false),
  };
}
