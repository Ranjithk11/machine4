type IpnUpdate = {
  status: string;
  paymentId?: string;
  at: number;
};

const updates = new Map<string, IpnUpdate>();

export function rememberAmazonPayIpn(orderId: string, status: string, paymentId?: string) {
  const id = orderId.trim();
  if (!id || !status) return;
  updates.set(id, { status, paymentId, at: Date.now() });
}

export function readAmazonPayIpn(orderId: string): IpnUpdate | undefined {
  return updates.get(orderId.trim());
}
