import React from "react";
import "./OrderProgress.css";

const STEPS = ["Ordered", "Payment Verified", "Completed", "Delivered"];

// When the order reached a step. Changes made before the store started saving these times have none.
const timeOf = (order, step) => {
  const times = order.statusTimes || {};
  switch (step) {
    case "Ordered":
      return order.createdAt || order.date;
    case "Payment Verified":
      return times.paymentVerified || (order.paymentVerification?.status === "verified" ? order.paymentVerification.checkedAt : null);
    case "Completed":
      return times.completed;
    case "Delivered":
      return times.delivered;
    case "Cancelled":
      return times.cancelled;
    default:
      return null;
  }
};

const StepTime = ({ value }) => {
  const d = new Date(value || NaN);
  if (Number.isNaN(d.getTime())) return null;
  const day = d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).replace(/\s/g, "").toLowerCase();
  return (
    <span className="progress-time">
      <span>{day}</span> <span>{time}</span>
    </span>
  );
};

// The line of steps on the Track Order page. status is the order's status as shown to the customer.
const OrderProgress = ({ order, status }) => {
  const isCancelled = status === "Cancelled";
  const steps = isCancelled ? ["Ordered", "Cancelled"] : STEPS;
  const reached = isCancelled ? 1 : Math.max(0, STEPS.indexOf(status));
  const last = steps.length - 1;
  // The line goes a little past the last finished step, to show the order is on its way to the next one
  const filled = reached >= last ? 100 : ((reached + 0.35) / last) * 100;

  return (
    <div className={`order-progress ${isCancelled ? "is-cancelled" : ""}`}>
      <div className="progress-line" aria-hidden="true">
        <div className="progress-line-filled" style={{ width: `${filled}%` }} />
      </div>
      <ol className="progress-steps">
        {steps.map((step, idx) => {
          const isDone = idx <= reached;
          return (
            <li key={step} className={`progress-step ${isDone ? "done" : ""}`} aria-current={idx === reached ? "step" : undefined}>
              <span className="progress-dot" aria-hidden="true">
                {isDone && (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10" strokeWidth="2" />
                    {step === "Cancelled" ? <path d="M8.8 8.8l6.4 6.4M15.2 8.8l-6.4 6.4" /> : <path d="M7.8 12.4l2.9 2.9 5.6-6" />}
                  </svg>
                )}
              </span>
              <span className="progress-title">{step}</span>
              {isDone && <StepTime value={timeOf(order, step)} />}
            </li>
          );
        })}
      </ol>
    </div>
  );
};

export default OrderProgress;
