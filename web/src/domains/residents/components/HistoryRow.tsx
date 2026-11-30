import { Row } from "@homeowner/bedrock";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronRight, History } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "../../../shared/i18n";
import { RowTile } from "../../../shared/ui/RowTile";
import { historyQuery } from "../api/queries";
import { HistorySheet } from "./HistorySheet";

/**
 * The "Histórico" Row of the Home tab's Lar list; it opens the Sheet with every Completion of the Home. Page 1 is
 * read when Lar mounts, so the Sheet usually opens with it ready; a failed read is left for the Sheet to show.
 * `timeZone` is the Home's, for the times.
 */
export function HistoryRow({ timeZone }: { timeZone: string }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const openerRef = useRef<HTMLButtonElement>(null);
  useEffect(() => void queryClient.prefetchInfiniteQuery(historyQuery({})), [queryClient]);
  return (
    <>
      <Row
        asChild
        className="my-0"
        leading={<RowTile icon={History} />}
        title={t("history.title")}
        caption={t("history.row.meta")}
        trailing={<ChevronRight size={20} aria-hidden="true" className="text-text-muted" />}
      >
        <button ref={openerRef} type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} />
      </Row>
      <HistorySheet open={open} onOpenChange={setOpen} returnFocusRef={openerRef} timeZone={timeZone} />
    </>
  );
}
