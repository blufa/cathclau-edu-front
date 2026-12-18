import type { ReactNode } from "react";
import { RouteTabs } from "@/components/layout/route-tabs";

export default function ClassTransferRefundsLayout({ children }: { children: ReactNode }) {
  return (
    <div>
      <RouteTabs
        tabs={[
          { label: "Factures élèves", href: "/invoices", permissions: ["facture:read"], module: "BILLING" },
          { label: "Frais scolaires", href: "/invoices/fees", permissions: ["frais_scolaire:read"], module: "BILLING" },
          { label: "Règles de facturation", href: "/invoices/rules", permissions: ["regle_facturation:read"], module: "BILLING" },
          { label: "Surplus de transfert", href: "/class-transfer-refunds", permissions: ["facture:update"], module: "BILLING" },
        ]}
      />
      {children}
    </div>
  );
}
