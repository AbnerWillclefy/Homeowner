import { Button, Card, DescriptionList } from "@homeowner/bedrock";
import { Amount } from "@homeowner/bedrock/finance";
import { Link } from "react-router";
import { useMediaQuery } from "../../../shared/useMediaQuery";
import { useHiddenProps } from "../../../shared/HideValues";
import { useI18n } from "../../../shared/i18n/I18nProvider";
import type { Bill } from "../../bills/api";

// Duplicates --bp-desktop in Bedrock's tokens.css: matchMedia cannot read custom properties.
const DESKTOP = "(min-width: 1024px)";

/** The month's Bills, which this screen's chart leaves out, and the way to the Bills screen. */
export function FixedBillsCard({ bills, search }: { bills: Bill[]; search: string }) {
  const { t, locale } = useI18n();
  const hidden = useHiddenProps();
  const desktop = useMediaQuery(DESKTOP);
  if (bills.length === 0) return null;
  return (
    <Card>
      <h2 className="card-label text-text-muted">{t("categories.fixed.title")}</h2>
      <DescriptionList items={bills.map((b) => ({ label: b.name, value: <Amount cents={b.expectedCents} size="sm" locale={locale} {...hidden} /> }))} />
      {desktop ? (
        <Link to={{ pathname: "/bills", search }} className="br-link self-start">{t("categories.fixed.open")}</Link>
      ) : (
        <Button asChild variant="ghost" size="lg" className="w-full">
          <Link to={{ pathname: "/bills", search }}>{t("categories.fixed.open")}</Link>
        </Button>
      )}
    </Card>
  );
}
