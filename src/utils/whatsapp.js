import { formatCurrency } from './currency';

// Número central da Kuvangana (contacto público, ver Contato.jsx)
const WHATSAPP_NUMBER = (
	import.meta.env.VITE_WHATSAPP_NUMBER || '244943984787'
).replace(/\D/g, '');

const formatVariantLabel = (variantOptions) => {
	if (!variantOptions?.options || typeof variantOptions.options !== 'object') return null;
	const values = Object.values(variantOptions.options).filter(Boolean);
	return values.length ? values.join(' / ') : null;
};

/**
 * Monta a mensagem do pedido a partir do resumo devolvido pelo backend
 * (createOrder) — agrupada por loja, com preços validados no servidor.
 */
export const buildOrderWhatsappMessage = ({
	orderId,
	customerName,
	customerPhone,
	summary,
}) => {
	const shortId = orderId ? `#${orderId.slice(0, 8).toUpperCase()}` : '';
	const lines = [`Olá Kuvangana! Fiz um pedido no site. ${shortId}`.trim(), ''];

	if (customerName) lines.push(`Nome: ${customerName}`);
	if (customerPhone) lines.push(`Telefone: ${customerPhone}`);
	lines.push('');

	for (const storeOrder of summary?.storeOrders || []) {
		lines.push(`— ${storeOrder.storeName || 'Loja'} —`);
		for (const item of storeOrder.items || []) {
			const variantLabel = formatVariantLabel(item.variantOptions);
			const label = variantLabel ? `${item.name} (${variantLabel})` : item.name;
			lines.push(`• ${label} x${item.quantity} — ${formatCurrency(item.unitPrice * item.quantity)}`);
		}
		lines.push(`Subtotal ${storeOrder.storeName || 'Loja'}: ${formatCurrency(storeOrder.total)}`);
		lines.push('');
	}

	if (summary?.coupon?.code) {
		lines.push(`Cupão: ${summary.coupon.code} (-${formatCurrency(summary.coupon.discountAmount)})`);
	}

	if (summary?.deliveryOption === 'pickup') {
		lines.push('Entrega: Levantar na Sede');
	} else {
		const zone = summary?.deliveryZoneName ? ` (${summary.deliveryZoneName})` : '';
		lines.push(`Entrega${zone}: ${formatCurrency(summary?.deliveryPrice || 0)}`);
		if (summary?.shippingAddress) lines.push(`Morada: ${summary.shippingAddress}`);
	}

	lines.push('');
	lines.push(`Total: ${formatCurrency(summary?.totalAmount || 0)}`);
	lines.push('');
	lines.push('Aguardo as instruções de pagamento. Obrigado!');

	return lines.join('\n');
};

export const buildOrderWhatsappUrl = (message) =>
	`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
