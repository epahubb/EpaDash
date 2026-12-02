import { useOutletContext } from "react-router-dom";
import { Card, PageHeader, Badge, Button } from "@epadash/ui";
import { Power, CheckCircle2, Wifi } from "lucide-react";

export default function AvailabilityPage() {
  const outletContext = useOutletContext();
  const isOnline = outletContext?.isOnline ?? false;
  const setIsOnline = outletContext?.setIsOnline;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Rider Availability"
        description="Manage your shift status and verify operational eligibility for incoming deliveries."
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Availability" }]}
      />
      <Card className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-12 w-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Wifi className="h-6 w-6" />
            </div>
            <div>
              <h3 className="text-base font-bold text-gray-900">Shift Status</h3>
              <p className="text-xs text-gray-500">
                Switch online to receive backend-dispatched delivery assignments.
              </p>
            </div>
          </div>
          <Badge variant={isOnline ? "success" : "default"} dot>
            {isOnline ? "Online" : "Offline"}
          </Badge>
        </div>

        <div className="pt-2 flex flex-wrap items-center gap-3">
          <Button
            size="lg"
            variant={isOnline ? "outline" : "primary"}
            className="min-h-[48px]"
            leftIcon={<Power className="h-4 w-4" />}
            onClick={() => setIsOnline?.(!isOnline)}
          >
            {isOnline ? "Go Offline" : "Go Online"}
          </Button>
          <span className="inline-flex items-center gap-1.5 text-xs text-emerald-700 font-medium">
            <CheckCircle2 className="h-4 w-4" />
            Account verified & eligible
          </span>
        </div>
      </Card>
    </div>
  );
}

