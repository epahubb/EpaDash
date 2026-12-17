import { useParams, Link } from "react-router-dom";
import { Card, Button, PageHeader, Badge } from "@epadash/ui";
import { ShoppingBag, ArrowLeft } from "lucide-react";
import { useCartStore } from "@/stores/cart-store";
import { formatCurrency, useNotification } from "@epadash/shared";

export default function ProductDetailPage() {
  const { id } = useParams();
  const addItem = useCartStore((s) => s.addItem);
  const notify = useNotification();

  const product = {
    id: id || "item_1",
    name: "Signature Assorted Meat Jollof",
    merchantId: "m1",
    merchantName: "Buka Restaurant Osu",
    price: 65,
    description:
      "Smoky firewood Ghanaian party jollof served with tender beef, goat meat, fried plantain, and house shito.",
    isAvailable: true,
  };

  const handleAdd = () => {
    addItem(product);
    notify.success("Added to cart", `${product.name} added to your basket.`);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={product.name}
        description={product.merchantName}
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "Businesses", href: "/businesses" },
          { label: "Product" },
        ]}
      >
        <Link to="/businesses/m1">
          <Button variant="outline" size="sm" leftIcon={<ArrowLeft className="h-4 w-4" />}>
            View Business
          </Button>
        </Link>
      </PageHeader>
      <Card className="max-w-2xl space-y-4">
        <div className="flex items-center justify-between">
          <Badge variant={product.isAvailable ? "success" : "danger"} dot>
            {product.isAvailable ? "Available" : "Out of Stock"}
          </Badge>
          <span className="text-xl font-bold text-gray-900">
            {formatCurrency(product.price)}
          </span>
        </div>
        <p className="text-sm text-gray-600 leading-relaxed">{product.description}</p>
        <div className="pt-2">
          <Button
            onClick={handleAdd}
            leftIcon={<ShoppingBag className="h-4 w-4" />}
          >
            Add to Cart
          </Button>
        </div>
      </Card>
    </div>
  );
}

