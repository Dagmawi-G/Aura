// How much of an order is paid and how much remains:
//   Ordered (payment not confirmed) -> nothing paid, all of it remains
//   Payment Verified, Completed     -> the prepayment is paid, the rest remains
//   Delivered                       -> all of it is paid (the remaining money was collected)
//   Cancelled                       -> not counted at all, prepayment included
export const orderMoney = (order) => {
  const total = Math.max(0, Number(order?.totalAmount || order?.amount) || 0);
  if (order?.status === "Cancelled") return { total: 0, paid: 0, remaining: 0 };
  let paid = 0;
  if (order?.status === "Delivered") paid = total;
  else if (order?.status === "Payment Verified" || order?.status === "Completed") paid = Math.min(total, Math.max(0, Number(order.prepaymentAmount) || 0));
  return { total, paid, remaining: total - paid };
};

// The paid / remaining split of one part of an order: an item line, or a fee (isFee = true).
// Money paid goes to the items first; only what is left over goes to the delivery and urgent fees.
// Several items in one order share it by their price.
export const splitPart = (order, amount, isFee = false) => {
  const { total, paid } = orderMoney(order);
  const value = Math.max(0, Number(amount) || 0);
  if (total <= 0) return { paid: 0, remaining: 0 };
  const itemsTotal = Math.min(
    total,
    (order.items || []).reduce((sum, i) => sum + (Number(i.price) || 0) * (Number(i.quantity) || 1), 0)
  );
  const paidToItems = Math.min(paid, itemsTotal);
  const poolPaid = isFee ? paid - paidToItems : paidToItems;
  const pool = isFee ? total - itemsTotal : itemsTotal;
  const paidPart = pool > 0 ? Math.min(value, value * (poolPaid / pool)) : 0;
  return { paid: paidPart, remaining: value - paidPart };
};
