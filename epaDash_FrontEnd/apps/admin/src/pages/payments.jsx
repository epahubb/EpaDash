import { PageHeader, Card, Table, StatusBadge, StatCard } from "@epadash/ui";
import { CreditCard, CheckCircle2, Clock } from "lucide-react";
import { formatCurrency } from "@epadash/shared";

const samplePayments = [
  { id: "PAY-9012", orderId: "ORD-8492", method: "Mobile Money", amount: 164.0, status: "paid", date: "Today, 14:20" },
  { id: "PAY-9011", orderId: "ORD-8488", method: "Card", amount: 90.75, status: "paid", date: "Today, 13:55" },
  { id: "PAY-9010", orderId: "ORD-8481", method: "Cash on Delivery", amount: 55.0, status: "unpaid", date: "Today, 12:10" },
];

export default function PaymentsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Payments & Reconciliation"
        description="Read-only payment oversight. Payment states are strictly verified and reconciled by the backend."
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Payments" }]}
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          icon={<CreditCard className="h-5 w-5" />}
          label="Total Settled Today"
          value={formatCurrency(254.75)}
        />
        <StatCard
          icon={<CheckCircle2 className="h-5 w-5" />}
          iconColor="text-emerald-600"
          iconBg="bg-emerald-50"
          label="Confirmed Transactions"
          value="2"
        />
        <StatCard
          icon={<Clock className="h-5 w-5" />}
          iconColor="text-amber-600"
          iconBg="bg-amber-50"
          label="Pending Settlement"
          value="1"
        />
      </div>

      <Card padding="none">
        <Table>
          <Table.Head>
            <Table.Row hoverable={false}>
              <Table.Th>Reference</Table.Th>
              <Table.Th>Order ID</Table.Th>
              <Table.Th>Method</Table.Th>
              <Table.Th align="right">Amount</Table.Th>
              <Table.Th>Status</Table.Th>
              <Table.Th>Timestamp</Table.Th>
            </Table.Row>
          </Table.Head>
          <Table.Body>
            {samplePayments.map((p) => (
              <Table.Row key={p.id}>
                <Table.Td className="font-mono font-medium text-gray-900">{p.id}</Table.Td>
                <Table.Td>{p.orderId}</Table.Td>
                <Table.Td>{p.method}</Table.Td>
                <Table.Td align="right" className="font-semibold">
                  {formatCurrency(p.amount)}
                </Table.Td>
                <Table.Td>
                  <StatusBadge status={p.status} />
                </Table.Td>
                <Table.Td className="text-gray-500">{p.date}</Table.Td>
              </Table.Row>
            ))}
          </Table.Body>
        </Table>
      </Card>
    </div>
  );
}

