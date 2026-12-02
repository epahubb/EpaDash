import { useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { orderCheckoutSchema } from "@epadash/validation";
import { Card, Button, TextInput, Textarea, RadioGroup, PageHeader, Alert } from "@epadash/ui";
import { formatCurrency, useNotification } from "@epadash/shared";
import { useCartStore } from "@/stores/cart-store";

export default function CheckoutPage() {
  const navigate = useNavigate();
  const notify = useNotification();
  const { items, subtotal, deliveryFee, serviceFee, total, clearCart } = useCartStore();

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(orderCheckoutSchema),
    defaultValues: {
      deliveryAddress: "",
      customerPhone: "",
      paymentMethod: "mobile_money",
      notes: "",
    },
  });

  const paymentMethod = watch("paymentMethod");

  const onSubmit = async (_values) => {
    notify.success(
      "Checkout Ready",
      "Order submission will connect to the confirmed backend checkout endpoint."
    );
    clearCart();
    navigate("/orders");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Checkout"
        description="Confirm delivery details and payment method. Final totals are verified by the backend."
      />
      {items.length === 0 && (
        <Alert
          variant="info"
          title="Your cart is empty"
          message="Add items from a partner business before submitting an order."
        />
      )}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <TextInput
              label="Delivery Address"
              placeholder="e.g. Plot 42, Ring Road Central, Accra"
              error={errors.deliveryAddress?.message}
              {...register("deliveryAddress")}
            />
            <TextInput
              label="Phone Number"
              placeholder="e.g. 0241234567"
              error={errors.customerPhone?.message}
              {...register("customerPhone")}
            />
            <RadioGroup
              name="paymentMethod"
              label="Payment Method"
              value={paymentMethod}
              onChange={(val) => setValue("paymentMethod", val, { shouldValidate: true })}
              error={errors.paymentMethod?.message}
              options={[
                { value: "mobile_money", label: "Mobile Money", description: "MTN MoMo, Telecel Cash, AT Money" },
                { value: "card", label: "Card Payment", description: "Visa or Mastercard" },
                { value: "cash_on_delivery", label: "Cash on Delivery", description: "Pay the rider at drop-off" },
              ]}
            />
            <Textarea
              label="Delivery Notes (Optional)"
              placeholder="Gate code, landmark, or drop-off instructions"
              rows={3}
              {...register("notes")}
            />
            <Button type="submit" size="lg" className="w-full" isLoading={isSubmitting}>
              Place Order
            </Button>
          </form>
        </Card>
        <Card className="h-fit space-y-3">
          <h3 className="text-base font-semibold text-gray-900">Estimated Summary</h3>
          <div className="space-y-2 text-sm text-gray-600">
            <div className="flex justify-between">
              <span>Items ({items.length})</span>
              <span>{formatCurrency(subtotal())}</span>
            </div>
            <div className="flex justify-between">
              <span>Estimated Delivery</span>
              <span>{formatCurrency(deliveryFee())}</span>
            </div>
            <div className="flex justify-between">
              <span>Estimated Service Fee</span>
              <span>{formatCurrency(serviceFee())}</span>
            </div>
            <div className="pt-2 border-t border-gray-100 flex justify-between font-bold text-gray-900">
              <span>Estimated Total</span>
              <span>{formatCurrency(total())}</span>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}

