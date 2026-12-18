// How much of an order is paid and how much remains:
//   Ordered (payment not confirmed) -> nothing paid, all of it remains
//   Payment Verified                -> the prepayment is paid, the rest remains
//   Completed                       -> all of it is paid (the remaining money was collected)
//   Cancelled                       -> not counted at all, prepayment included
export const orderMoney = (order) => {
  const total = Math.max(0, Number(order?.totalAmount || order?.amount) || 0);
  if (order?.status === "Cancelled") return { total: 0, paid: 0, remaining: 0 };
  let paid = 0;
  if (order?.status === "Completed") paid = total;
  else if (order?.status === "Payment Verified") paid = Math.min(total, Math.max(0, Number(order.prepaymentAmount) || 0));
  return { total, paid, remaining: total - paid };
};

// The paid / remaining split of one part of an order (an item, the delivery fee...),
// in the same proportion as the whole order
export const splitPart = (order, amount) => {
  const { total, paid } = orderMoney(order);
  const value = Math.max(0, Number(amount) || 0);
  if (total <= 0) return { paid: 0, remaining: 0 };
  const paidPart = value * (paid / total);
  return { paid: paidPart, remaining: value - paidPart };
};
