import { useParams, Link } from "react-router-dom";
import { Card, PageHeader, StatusBadge, Button } from "@epadash/ui";
import { MapPin, ArrowLeft } from "lucide-react";

export default function TrackOrderPage() {
  const { id } = useParams();

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Track Order ${id || ""}`}
        description="Live order status and rider progress updates."
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "Orders", href: "/orders" },
          { label: "Track" },
        ]}
      >
        <Link to={`/orders/${id || ""}`}>
          <Button variant="outline" size="sm" leftIcon={<ArrowLeft className="h-4 w-4" />}>
            Order Details
          </Button>
        </Link>
      </PageHeader>
      <Card className="space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-gray-900">Current Status</span>
          <StatusBadge status="out_for_delivery" />
        </div>
        <div className="rounded-xl bg-gray-100 border border-dashed border-gray-300 h-56 flex flex-col items-center justify-center text-center p-6">
          <MapPin className="h-8 w-8 text-emerald-600 mb-2" />
          <p className="text-sm font-semibold text-gray-800">Map & Live Rider Tracking</p>
          <p className="text-xs text-gray-500 mt-1 max-w-sm">
            Map viewport activates once the approved map provider key and live Socket.IO tracking contract are configured.
          </p>
        </div>
      </Card>
    </div>
  );
}

