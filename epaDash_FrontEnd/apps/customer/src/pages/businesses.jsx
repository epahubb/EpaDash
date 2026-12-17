import { Link } from "react-router-dom";
import { Card, PageHeader, Badge } from "@epadash/ui";
import { Store, Star, Clock, Bike } from "lucide-react";
import { formatCurrency } from "@epadash/shared";

const sampleBusinesses = [
  {
    id: "m1",
    name: "Buka Restaurant Osu",
    category: "Ghanaian & West African Specialities",
    rating: 4.9,
    deliveryTime: "20-30 min",
    deliveryFee: 12,
    isOpen: true,
  },
  {
    id: "m2",
    name: "Starbites Food Bar",
    category: "Continental Grills & Gourmet Burgers",
    rating: 4.7,
    deliveryTime: "25-40 min",
    deliveryFee: 15,
    isOpen: true,
  },
  {
    id: "m3",
    name: "Mama Lit Kitchen Labone",
    category: "Authentic Banku & Steaming Soups",
    rating: 4.9,
    deliveryTime: "20-35 min",
    deliveryFee: 10,
    isOpen: true,
  },
];

export default function BusinessesPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Partner Businesses"
        description="Browse local restaurants, kitchens, and stores on EpaDash."
        breadcrumbs={[{ label: "Home", href: "/" }, { label: "Businesses" }]}
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {sampleBusinesses.map((biz) => (
          <Link key={biz.id} to={`/businesses/${biz.id}`} className="block group">
            <Card hoverable className="h-full flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div className="h-11 w-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                    <Store className="h-5 w-5" />
                  </div>
                  <Badge variant={biz.isOpen ? "success" : "default"} dot>
                    {biz.isOpen ? "Open" : "Closed"}
                  </Badge>
                </div>
                <h3 className="text-base font-bold text-gray-900 group-hover:text-emerald-700">
                  {biz.name}
                </h3>
                <p className="text-xs text-gray-500 mt-1">{biz.category}</p>
              </div>
              <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between text-xs text-gray-600">
                <span className="inline-flex items-center gap-1 font-semibold">
                  <Star className="h-3.5 w-3.5 text-amber-400 fill-amber-400" />
                  {biz.rating}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 text-gray-400" />
                  {biz.deliveryTime}
                </span>
                <span className="inline-flex items-center gap-1 font-semibold text-gray-900">
                  <Bike className="h-3.5 w-3.5 text-emerald-600" />
                  {formatCurrency(biz.deliveryFee)}
                </span>
              </div>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}

