import { useState } from "react";
import { PageHeader, Card, Table, StatusBadge, Button } from "@epadash/ui";
import { RefreshCw } from "lucide-react";

const initialInventory = [
  { id: "prd_1", name: "Signature Assorted Meat Jollof", category: "Rice & Mains", stock: 24, status: "active" },
  { id: "prd_2", name: "Banku with Grilled Tilapia", category: "Local Dishes", stock: 12, status: "active" },
  { id: "prd_3", name: "Chilled Hibiscus Sobolo (500ml)", category: "Beverages", stock: 0, status: "inactive" },
];

export default function InventoryPage() {
  const [items, setItems] = useState(initialInventory);

  const toggleAvailability = (id) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              status: item.status === "active" ? "inactive" : "active",
            }
          : item
      )
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inventory & Availability"
        description="Review product stock and toggle availability. Authoritative stock validation is enforced by the backend."
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Inventory" }]}
      />
      <Card padding="none">
        <Table>
          <Table.Head>
            <Table.Row hoverable={false}>
              <Table.Th>Product</Table.Th>
              <Table.Th>Category</Table.Th>
              <Table.Th align="right">Stock Qty</Table.Th>
              <Table.Th>Status</Table.Th>
              <Table.Th align="right">Action</Table.Th>
            </Table.Row>
          </Table.Head>
          <Table.Body>
            {items.map((item) => (
              <Table.Row key={item.id}>
                <Table.Td className="font-medium text-gray-900">{item.name}</Table.Td>
                <Table.Td>{item.category}</Table.Td>
                <Table.Td align="right">{item.stock}</Table.Td>
                <Table.Td>
                  <StatusBadge status={item.status} />
                </Table.Td>
                <Table.Td align="right">
                  <Button
                    variant="outline"
                    size="sm"
                    leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                    onClick={() => toggleAvailability(item.id)}
                  >
                    {item.status === "active" ? "Mark Unavailable" : "Mark Available"}
                  </Button>
                </Table.Td>
              </Table.Row>
            ))}
          </Table.Body>
        </Table>
      </Card>
    </div>
  );
}

