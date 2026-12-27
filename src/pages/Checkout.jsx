import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { IoArrowBack, IoCheckmarkCircle } from 'react-icons/io5';
import { FaWhatsapp } from 'react-icons/fa';
import useDocumentTitle from '../hooks/useDocumentTitle';
import Header from '../components/Header';
import CheckoutSteps from '../components/CheckoutSteps';
import OrderSummary from '../components/OrderSummary';
import useCartStore from '../stores/cartStore';
import useAuthStore from '../stores/authStore';
import { notyf } from '../utils/notyf';
import { clearBuyNowIntent, takeBuyNowItems } from '../utils/buyNow';
import { formatCurrency } from '../utils/currency';
import { useCreateOrder } from '../hooks/queries/useOrders';
import { buildOrderWhatsappMessage, buildOrderWhatsappUrl } from '../utils/whatsapp';
import http from '../services/http';

const Checkout = () => {
	useDocumentTitle('Checkout - Kuvangana');
	const { cartItems, clearCart, appliedCoupon, setAppliedCoupon } = useCartStore();
	const { user } = useAuthStore();
	const [currentStep, setCurrentStep] = useState(1);

	// "Comprar Agora": consome os itens efémeros (leitura pura no mount)
	const [buyNowItems] = useState(takeBuyNowItems);

	useEffect(() => {
		clearBuyNowIntent();
	}, []);

	const activeItems = buyNowItems?.length ? buyNowItems : cartItems;

	const [orderPlaced, setOrderPlaced] = useState(false);
	const [orderId, setOrderId] = useState('');
	const [whatsappUrl, setWhatsappUrl] = useState('');
	const { mutateAsync: createOrder, isPending: creatingOrder } = useCreateOrder();

	// Delivery state
	const [deliveryOption, setDeliveryOption] = useState('delivery');
	const [deliveryZones, setDeliveryZones] = useState([]);
	const [selectedZoneId, setSelectedZoneId] = useState('');
	const [selectedZonePrice, setSelectedZonePrice] = useState(0);
	const [zonesLoading, setZonesLoading] = useState(false);

	// User saved address
	const [savedAddress, setSavedAddress] = useState('');

	// Dados do cliente (guest: nome + telefone; logado: pré-preenchidos do perfil)
	const [customerName, setCustomerName] = useState(user ? `${user.name || ''} ${user.surname || ''}`.trim() : '');
	const [phone, setPhone] = useState(user?.phone || '');

	// Form states
	const [shippingInfo, setShippingInfo] = useState({
		useSavedAddress: true,
		address: '',
	});

	const [errors, setErrors] = useState({});

	// Fetch delivery zones
	useEffect(() => {
		const fetchZones = async () => {
			setZonesLoading(true);
			try {
				const res = await http.get('/delivery-zones');
				if (res?.success && res.data?.zones) {
					setDeliveryZones(res.data.zones);
				}
			} catch { } finally {
				setZonesLoading(false);
			}
		};
		fetchZones();
	}, []);

	// Fetch user profile for saved address
	useEffect(() => {
		const fetchProfile = async () => {
			try {
				const res = await http.get('/users/profile');
				if (res?.success && res.user?.details?.shippingAddress) {
					setSavedAddress(res.user.details.shippingAddress);
				}
			} catch { }
		};
		if (user) fetchProfile();
	}, [user]);

	// Update price when zone changes
	const handleZoneChange = (zoneId) => {
		setSelectedZoneId(zoneId);
		const zone = deliveryZones.find(z => z.id === zoneId);
		setSelectedZonePrice(zone ? Number(zone.price) : 0);
	};

	const finalAddress = shippingInfo.useSavedAddress && savedAddress ? savedAddress : shippingInfo.address;

	const validateStep1 = () => {
		const newErrors = {};

		if (!customerName.trim()) {
			newErrors.name = 'O nome é obrigatório para realizar a compra.';
		}

		// Telefone obrigatório
		if (!phone.trim()) {
			newErrors.phone = 'O telefone é obrigatório para realizar a compra.';
		}

		if (deliveryOption === 'delivery') {
			// Validar morada apenas se não estiver a usar a guardada
			if (!shippingInfo.useSavedAddress || !savedAddress) {
				if (!shippingInfo.address.trim()) newErrors.address = 'Endereço é obrigatório';
			}
			if (!selectedZoneId) newErrors.deliveryZone = 'Seleccione uma zona de entrega';
		}

		setErrors(newErrors);
		return Object.keys(newErrors).length === 0;
	};

	const handleNext = () => {
		if (currentStep === 1 && validateStep1()) {
			setCurrentStep(2);
			setErrors({});
		}
	};

	const handleBack = () => {
		if (currentStep > 1) {
			setCurrentStep(currentStep - 1);
			setErrors({});
		}
	};

	const handlePlaceOrder = async () => {
		try {
			const payload = {
				items: activeItems.map(i => ({ productId: i.productId ?? i.id, quantity: i.quantity, variantId: i.variantId || null })),
				shippingAddress: deliveryOption === 'delivery' ? finalAddress : 'Levantar na Sede',
				couponCode: appliedCoupon?.code,
				deliveryOption,
			};
			if (deliveryOption === 'delivery' && selectedZoneId) {
				payload.deliveryZoneId = selectedZoneId;
			}
			if (user) {
				// Logado: telefone vai para o perfil no backend, se tiver mudado
				if (phone.trim()) payload.phone = phone.trim();
			} else {
				payload.guestName = customerName.trim();
				payload.guestPhone = phone.trim();
			}

			const res = await createOrder(payload);

			if (res?.success) {
				const summary = res.data || {};
				const url = buildOrderWhatsappUrl(buildOrderWhatsappMessage({
					orderId: summary.orderId || '',
					customerName: customerName.trim(),
					customerPhone: phone.trim(),
					summary,
				}));
				setWhatsappUrl(url);
				setOrderId(summary.orderId || '');
				setOrderPlaced(true);
				clearCart();
				setAppliedCoupon(null);
				// O popup pode ser bloqueado após o await — o botão no ecrã de sucesso é a alternativa
				window.open(url, '_blank', 'noopener');
			} else {
				notyf.error(res?.msg || 'Erro ao realizar pedido.');
			}
		} catch {
			notyf.error('Erro ao conectar ao servidor.');
		}
	};

	if (orderPlaced) {
		return (
			<div className="bg-sand min-h-screen">
				<Header />
				<div className="max-w-2xl mx-auto px-4 py-12">
					<div className="bg-white rounded-2xl shadow-md p-8 lg:p-12 text-center">
						<div className="w-20 h-20 mx-auto mb-6 bg-accent/10 rounded-full flex items-center justify-center">
							<IoCheckmarkCircle className="w-12 h-12 text-accent" />
						</div>
						<h1 className="text-2xl lg:text-3xl font-display text-[#1C1917] mb-4">
							Pedido Criado com Sucesso!
						</h1>
						<p className="text-[#78716C] mb-6">
							Falta só confirmar pelo WhatsApp: toque no botão abaixo para enviar o seu pedido
							e receber as instruções de pagamento (Multicaixa Express ou transferência bancária).
						</p>
						<div className="bg-accent/5 border border-accent/20 rounded-xl p-4 mb-6">
							<p className="text-sm text-accent">
								<strong>Número do Pedido:</strong> #{orderId.slice(0, 8).toUpperCase()}
							</p>
						</div>
						{whatsappUrl && (
							<a
								href={whatsappUrl}
								target="_blank"
								rel="noopener noreferrer"
								className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-[#25D366] hover:bg-[#128C7E] text-white font-display font-semibold rounded-full transition-all duration-300 hover:-translate-y-0.5 shadow-md hover:shadow-lg mb-3 w-full sm:w-auto"
							>
								<FaWhatsapp className="text-xl" />
								Enviar pedido pelo WhatsApp
							</a>
						)}
						<p className="text-xs text-[#78716C] mb-6">
							{user
								? <>Pode também acompanhar o pedido no <Link to="/dashboard" className="text-accent hover:underline">painel de cliente</Link> e enviar o comprovativo mais tarde.</>
								: 'Guarde o número do pedido e continue a conversa no WhatsApp para enviar o comprovativo e acompanhar a entrega.'}
						</p>
						<div>
							<Link
								to="/"
								className="inline-block px-6 py-3 border-2 border-accent/20 text-accent font-display font-semibold rounded-full transition-all duration-300 hover:bg-accent/5"
							>
								Voltar para Home
							</Link>
						</div>
					</div>
				</div>
			</div>
		);
	}

	if (!activeItems?.length) {
		return (
			<div className="bg-sand min-h-screen">
				<Header />
				<div className="max-w-2xl mx-auto px-4 py-12">
					<div className="bg-white rounded-2xl shadow-md p-8 lg:p-12 text-center">
						<h1 className="text-2xl font-display text-[#1C1917] mb-4">O seu carrinho está vazio</h1>
						<p className="text-[#78716C] mb-6">Adicione produtos para finalizar a compra.</p>
						<Link
							to="/produtos"
							className="inline-block px-6 py-3 bg-accent hover:bg-accent-dark text-white font-display font-semibold rounded-full transition-all duration-300 hover:-translate-y-0.5 shadow-md hover:shadow-lg"
						>
							Explorar Produtos
						</Link>
					</div>
				</div>
			</div>
		);
	}

	return (
		<div className="bg-sand min-h-screen">
			<Header />

			<div className="max-w-[1200px] mx-auto px-4 py-6 lg:py-8">
				<Link
					to="/cart"
					className="inline-flex items-center gap-2 text-accent hover:text-accent-dark mb-4 text-sm font-body"
				>
					<IoArrowBack className="w-4 h-4" />
					Voltar ao Carrinho
				</Link>

				<h1 className="text-2xl lg:text-3xl font-display text-[#1C1917] mb-6">
					Finalizar Compra
				</h1>

				<CheckoutSteps currentStep={currentStep} onStepClick={setCurrentStep} />

				<div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
					<div className="lg:col-span-2">
						<div className="bg-white rounded-2xl shadow-md p-6 md:p-8">
							{currentStep === 1 && (
								<div>
									<h2 className="text-xl font-display text-[#1C1917] mb-6">
										Dados e Envio
									</h2>

									{/* Nome do cliente */}
									<div className="mb-6">
										<h3 className="text-sm font-semibold text-[#1C1917] mb-3">Nome Completo</h3>
										<input
											type="text"
											value={customerName}
											onChange={(e) => { setCustomerName(e.target.value); if (errors.name) setErrors(prev => ({ ...prev, name: '' })); }}
											className={`w-full px-4 py-3 rounded-xl border focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/10 transition-all bg-white ${errors.name ? 'border-red-500' : 'border-accent/20'}`}
											placeholder="O seu nome"
										/>
										{errors.name && <p className="text-xs text-red-500 mt-1">{errors.name}</p>}
									</div>

									{/* Telefone de contacto */}
									<div className="mb-6">
										<h3 className="text-sm font-semibold text-[#1C1917] mb-3">Telefone de Contacto</h3>
										<p className="text-xs text-[#78716C] mb-2">Necessário para acompanhamento do pedido e entregas{user ? '' : ' pelo WhatsApp'}.</p>
										<div className="flex">
											<span className="inline-flex items-center px-3 py-3 rounded-l-xl border border-r-0 border-accent/20 bg-sand text-[#78716C] text-sm font-medium select-none">
												+244
											</span>
											<input
												type="tel"
												value={phone}
												onChange={(e) => { setPhone(e.target.value); if (errors.phone) setErrors(prev => ({ ...prev, phone: '' })); }}
												className={`w-full px-4 py-3 rounded-r-xl border focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/10 transition-all bg-white ${errors.phone ? 'border-red-500' : 'border-accent/20'}`}
												placeholder="9xx xxx xxx"
											/>
										</div>
										{errors.phone && <p className="text-xs text-red-500 mt-1">{errors.phone}</p>}
									</div>

									{/* Delivery Option */}
									<div className="mb-6">
										<h3 className="text-sm font-semibold text-[#1C1917] mb-3">Opção de Entrega</h3>
										<div className="space-y-3">
											<div
												onClick={() => { setDeliveryOption('delivery'); setSelectedZoneId(''); setSelectedZonePrice(0); }}
												className={`p-4 border-2 rounded-xl cursor-pointer transition-all ${deliveryOption === 'delivery'
													? 'border-accent bg-accent/5'
													: 'border-accent/10 hover:border-accent/30'
												}`}
											>
												<div className="flex items-center gap-3">
													<input type="radio" checked={deliveryOption === 'delivery'}
														onChange={() => { setDeliveryOption('delivery'); setSelectedZoneId(''); setSelectedZonePrice(0); }}
														className="w-4 h-4 accent-accent" />
													<div>
														<p className="font-display text-[#1C1917]">Entrega ao Domicílio</p>
														<p className="text-xs text-[#78716C]">Receba na sua morada</p>
													</div>
												</div>
											</div>

											<div
												onClick={() => { setDeliveryOption('pickup'); setSelectedZoneId(''); setSelectedZonePrice(0); }}
												className={`p-4 border-2 rounded-xl cursor-pointer transition-all ${deliveryOption === 'pickup'
													? 'border-accent bg-accent/5'
													: 'border-accent/10 hover:border-accent/30'
												}`}
											>
												<div className="flex items-center gap-3">
													<input type="radio" checked={deliveryOption === 'pickup'}
														onChange={() => { setDeliveryOption('pickup'); setSelectedZoneId(''); setSelectedZonePrice(0); }}
														className="w-4 h-4 accent-accent" />
													<div>
														<p className="font-display text-[#1C1917]">Levantar na Sede</p>
														<p className="text-xs text-[#78716C]">Vai buscar pessoalmente à nossa sede</p>
													</div>
												</div>
											</div>
										</div>
									</div>

									{deliveryOption === 'delivery' && (
										<>
											<div className="mb-6">
												<h3 className="text-sm font-semibold text-[#1C1917] mb-3">Zona de Entrega</h3>
												<select
													value={selectedZoneId}
													onChange={(e) => handleZoneChange(e.target.value)}
													className={`w-full px-4 py-3 border rounded-xl focus:outline-none focus:ring-2 focus:ring-accent/30 bg-white text-[#1C1917] font-body ${errors.deliveryZone ? 'border-red-500' : 'border-accent/20'}`}
												>
													<option value="">Seleccione a zona de entrega</option>
													{zonesLoading ? (
														<option disabled>A carregar...</option>
													) : deliveryZones.length === 0 ? (
														<option disabled>Nenhuma zona disponível</option>
													) : (
														deliveryZones.map(zone => (
															<option key={zone.id} value={zone.id}>
																{zone.name} — {formatCurrency(Number(zone.price))}
															</option>
														))
													)}
												</select>
												{errors.deliveryZone && (
													<p className="text-xs text-red-500 mt-1">{errors.deliveryZone}</p>
												)}
												{selectedZonePrice > 0 && (
													<p className="text-xs text-accent mt-2">
														Custo de entrega: {formatCurrency(selectedZonePrice)}
													</p>
												)}
											</div>

											<div className="mb-6">
												<h3 className="text-sm font-semibold text-[#1C1917] mb-3">Morada de Entrega</h3>

												{savedAddress && (
													<div className="mb-3">
														<label className={`flex items-center gap-3 p-3 border-2 rounded-xl cursor-pointer transition-all ${shippingInfo.useSavedAddress ? 'border-accent bg-accent/5' : 'border-accent/10'}`}>
															<input type="radio" checked={shippingInfo.useSavedAddress}
																onChange={() => setShippingInfo({ useSavedAddress: true, address: savedAddress })}
																className="w-4 h-4 accent-accent" />
															<div>
																<p className="text-sm font-display text-[#1C1917]">Usar morada guardada</p>
																<p className="text-xs text-[#78716C]">{savedAddress}</p>
															</div>
														</label>
														<label className={`flex items-center gap-3 p-3 border-2 rounded-xl cursor-pointer transition-all mt-2 ${!shippingInfo.useSavedAddress ? 'border-accent bg-accent/5' : 'border-accent/10'}`}>
															<input type="radio" checked={!shippingInfo.useSavedAddress}
																onChange={() => setShippingInfo({ useSavedAddress: false, address: '' })}
																className="w-4 h-4 accent-accent" />
															<div>
																<p className="text-sm font-display text-[#1C1917]">Nova morada</p>
															</div>
														</label>
													</div>
												)}

												{(!savedAddress || !shippingInfo.useSavedAddress) && (
													<div>
														<label className="block text-sm font-body text-[#78716C] mb-1">Endereço Completo *</label>
														<input type="text" value={shippingInfo.address}
															onChange={(e) => setShippingInfo({ ...shippingInfo, address: e.target.value, useSavedAddress: false })}
															className={`w-full px-4 py-3 border rounded-xl focus:outline-none focus:ring-2 focus:ring-accent/30 bg-white text-[#1C1917] placeholder:text-[#78716C]/60 font-body ${errors.address ? 'border-red-500' : 'border-accent/20'}`}
															placeholder="Rua da Independência, Prédio 123, Apt 4B" />
														{errors.address && <p className="text-xs text-red-500 mt-1">{errors.address}</p>}
													</div>
												)}
											</div>
										</>
									)}

									{deliveryOption === 'pickup' && (
										<div className="bg-accent/5 border border-accent/20 rounded-xl p-4">
											<p className="text-sm text-accent">
												<strong>Levantamento na Sede</strong>
											</p>
											<p className="text-xs text-[#78716C] mt-1">
												Confirmaremos pelo WhatsApp quando a encomenda estiver pronta para levantamento.
												Os vendedores são responsáveis por fazer chegar os produtos à nossa sede.
											</p>
										</div>
									)}
								</div>
							)}

							{currentStep === 2 && (
								<div>
									<h2 className="text-xl font-display text-[#1C1917] mb-6">
										Revisar Pedido
									</h2>

									<div className="mb-6">
										<h3 className="font-display text-[#1C1917] mb-3">Cliente</h3>
										<div className="bg-accent/5 rounded-xl p-4 space-y-1">
											<p className="text-sm text-[#1C1917]">
												<strong>Nome:</strong> {customerName}
											</p>
											{user?.email && (
												<p className="text-sm text-[#1C1917]">
													<strong>Email:</strong> {user.email}
												</p>
											)}
											<p className="text-sm text-[#1C1917]">
												<strong>Telefone:</strong> {phone || '—'}
											</p>
										</div>
									</div>

									<div className="mb-6">
										<h3 className="font-display text-[#1C1917] mb-3">Informações de Envio</h3>
										<div className="bg-accent/5 rounded-xl p-4 space-y-1">
											{deliveryOption === 'delivery' ? (
												<>
													<p className="text-sm text-[#1C1917]">
														<strong>Endereço:</strong> {finalAddress}
													</p>
													{selectedZonePrice > 0 && (
														<p className="text-sm text-[#1C1917]">
															<strong>Zona de Entrega:</strong> {deliveryZones.find(z => z.id === selectedZoneId)?.name} — {formatCurrency(selectedZonePrice)}
														</p>
													)}
												</>
											) : (
												<p className="text-sm text-[#1C1917]">
													<strong>Opção:</strong> Levantar na Sede
												</p>
											)}
										</div>
										<button
											onClick={() => setCurrentStep(1)}
											className="text-sm text-accent hover:text-accent-dark mt-2 font-body cursor-pointer"
										>
											Editar
										</button>
									</div>

									<div className="mb-6">
										<h3 className="font-display text-[#1C1917] mb-3">Pagamento</h3>
										<div className="bg-accent/5 rounded-xl p-4 space-y-1">
											<p className="text-sm text-[#1C1917]">
												O pagamento é feito na conversa do WhatsApp, após enviar o pedido:
											 indicaremos as coordenadas de <strong>Multicaixa Express</strong> ou
											 <strong> Transferência Bancária</strong> para o total indicado no resumo.
											</p>
											<p className="text-xs text-[#78716C]">
												Pode enviar o comprovativo na própria conversa{user ? ' ou mais tarde pelo painel de cliente' : ''}.
											</p>
										</div>
									</div>

									<div className="bg-accent/5 border border-accent/20 rounded-xl p-4">
										<p className="text-xs text-[#78716C]">
											Ao finalizar a compra, você concorda com nossos{' '}
											<Link to="/termos" className="text-accent hover:underline">
												Termos de Uso
											</Link>{' '}
											e{' '}
											<Link to="/privacidade" className="text-accent hover:underline">
												Política de Privacidade
											</Link>
											.
										</p>
									</div>
								</div>
							)}

							<div className="flex gap-3 mt-6 pt-6 border-t border-accent/10">
								{currentStep > 1 && (
									<button
										onClick={handleBack}
										className="flex-1 px-6 py-3 border-2 border-[#1C1917]/20 text-[#1C1917] font-display font-semibold rounded-xl hover:border-accent hover:text-accent transition-all duration-300 cursor-pointer"
									>
										Voltar
									</button>
								)}
								{currentStep < 2 ? (
									<button
										onClick={handleNext}
										className="flex-1 px-6 py-3 bg-accent hover:bg-accent-dark text-white font-display font-semibold rounded-xl transition-all duration-300 hover:-translate-y-0.5 shadow-md hover:shadow-lg cursor-pointer"
									>
										Continuar
									</button>
								) : (
									<button
										onClick={handlePlaceOrder}
										disabled={creatingOrder}
										className="flex-1 px-6 py-3 bg-accent hover:bg-accent-dark text-white font-display font-semibold rounded-xl transition-all duration-300 hover:-translate-y-0.5 shadow-md hover:shadow-lg cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-2"
									>
										<FaWhatsapp className="text-lg" />
										{creatingOrder ? 'A processar...' : 'Finalizar e Enviar pelo WhatsApp'}
									</button>
								)}
							</div>
						</div>
					</div>

					<div className="lg:col-span-1">
						<OrderSummary showPromoCode={false}
							items={activeItems}
							deliveryOption={deliveryOption}
							deliveryPrice={selectedZonePrice}
							deliveryZoneName={deliveryZones.find(z => z.id === selectedZoneId)?.name} />
					</div>
				</div>
			</div>
		</div>
	);
};

export default Checkout;
