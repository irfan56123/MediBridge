const inrFormatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export const formatCurrency = (amount) => {
  const value = Number(amount);
  return `₹${inrFormatter.format(Number.isFinite(value) ? value : 0)}`;
};
