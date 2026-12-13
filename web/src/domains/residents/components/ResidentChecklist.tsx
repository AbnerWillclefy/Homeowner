import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { List, Row } from "@homeowner/bedrock";
import type { Resident } from "../api/api";
import { Avatar } from "./Avatar";

/**
 * The Home's Residents as a list of checkbox rows: each row, with its Avatar, is the control (Bedrock has no checkbox
 * with a face). The group wraps the list, so the <ul> keeps its list role and its rows stay list items. `caption`
 * words a second line under a name.
 */
export function ResidentChecklist({
  labelledBy,
  describedBy,
  residents,
  selected,
  onChange,
  nameOf = (resident) => resident.name,
  caption,
}: {
  labelledBy: string;
  describedBy?: string;
  residents: Resident[];
  selected: string[];
  onChange(next: string[]): void;
  nameOf?(resident: Resident): string;
  caption?(resident: Resident): ReactNode;
}) {
  return (
    <div role="group" aria-labelledby={labelledBy} aria-describedby={describedBy}>
      <List>
        {residents.map((resident) => {
          const on = selected.includes(resident.id);
          return (
            <Row key={resident.id} asChild leading={<Avatar resident={resident} />} title={nameOf(resident)} caption={caption?.(resident)} trailing={<Box checked={on} />}>
              <button type="button" role="checkbox" aria-checked={on} onClick={() => onChange(on ? selected.filter((rid) => rid !== resident.id) : [...selected, resident.id])} />
            </Row>
          );
        })}
      </List>
    </div>
  );
}

/** The box at the end of a Resident's row, drawn as Bedrock's Checkbox; the row's button is the control. */
function Box({ checked }: { checked: boolean }) {
  return (
    <span aria-hidden="true" className={`grid size-6 shrink-0 place-items-center rounded-sm border ${checked ? "border-brand bg-brand text-on-brand" : "border-border-strong bg-surface-sunken"}`}>
      {checked && <Check className="size-4" strokeWidth={3} />}
    </span>
  );
}
