import { useState } from "react";
import { Sparkles, X } from "lucide-react";
import ChangeablePricingSection, {
  type Plan,
} from "@/components/changeable-pricing-section";
import { createProOrder } from "../api/client";

interface PricingModalProps {
  onClose: () => void;
}

const DAWALENS_PLANS: Plan[] = [
  {
    id: "free",
    name: "Notifyy Me Free",
    description: "Essential prescription safety & generic lookup",
    priceMonthly: "₹0",
    priceYearly: "₹0",
    featuresLabel: "Included features:",
    features: [
      { text: "5 Rx / Lab scans per month" },
      { text: "Exact-salt duplicate alerts" },
      { text: "PMBJP Jan Aushadhi price lookup" },
    ],
  },
  {
    id: "pro",
    name: "Notifyy Me Family Pro",
    description: "Complete elder care & longitudinal biomarker tracking",
    priceMonthly: "₹199",
    priceYearly: "₹1,499",
    badge: "Best Value",
    featuresLabel: "Everything in Free, plus:",
    features: [
      { text: "Unlimited Rx & Lab PDF scans" },
      { text: "Up to 6 family member profiles" },
      { text: "Pre-threshold lab drift & 1-page Doctor PDF" },
    ],
  },
];

export function PricingModal({ onClose }: PricingModalProps) {
  const [orderInfo, setOrderInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleContinue = async (
    planId: string,
    billingCycle: "monthly" | "yearly"
  ) => {
    if (planId === "free") {
      onClose();
      return;
    }
    setError(null);
    setOrderInfo(null);
    try {
      const order = await createProOrder();
      setOrderInfo(
        `Razorpay Checkout Ready (${billingCycle}): Order ${order.order_id} • ₹${
          order.amount_paise / 100
        }`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not initiate Razorpay order"
      );
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pricing-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-sm"
    >
      <div className="clinical-card max-h-[90vh] w-full max-w-2xl overflow-y-auto p-6">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-amber-600" />
            <h2
              id="pricing-modal-title"
              className="text-lg font-extrabold text-slate-900"
            >
              Notifyy Me Family Plans
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close pricing"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4">
          <ChangeablePricingSection
            title="Choose your care plan"
            plans={DAWALENS_PLANS}
            defaultPlanId="pro"
            defaultBillingCycle="monthly"
            monthlyLabel="Monthly"
            yearlyLabel="Yearly (Save 37%)"
            buttonText="Proceed with Razorpay"
            onContinue={handleContinue}
          />
        </div>

        {orderInfo && (
          <p className="mt-4 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-900">
            {orderInfo}
          </p>
        )}
        {error && (
          <p className="mt-4 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-900">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
