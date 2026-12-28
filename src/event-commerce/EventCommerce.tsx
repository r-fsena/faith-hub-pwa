import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import QRCode from 'qrcode';
import { CommerceError, money, participantTotal, statusLabel } from './types';
import type { CommerceRequest, EventCaravan, EventCaravanInvitation, EventOffer, EventOffers, EventOrder, EventOrderItem, EventParticipant } from './types';
import { EventCaravanPanel } from './EventCaravans';
import { buyerCpfDigits, formatBuyerCpf, validBuyerCpf } from './buyerCpf';
import './event-commerce.css';

const pending = (order: EventOrder) => ['PENDING', 'RESERVED', 'PAYMENT_PENDING', 'PAYMENT_CREATING', 'PAYMENT_PROCESSING', 'PAYMENT_SETUP', 'AWAITING_PAYMENT', 'PAYMENT_RECONCILING'].includes(order.status);
const errorText = (error: unknown) => error instanceof Error ? error.message : 'Não foi possível concluir. Tente novamente.';

function TicketCard({ item }: { item: EventOrderItem }) {
  const [qr, setQr] = useState('');
  const ticket = item.ticket;
  const usable = item.status !== 'CANCELED' && item.status !== 'CANCELLED' && ticket?.status === 'PAID';
  const token = usable ? ticket?.qrcode_token : undefined;
  useEffect(() => {
    let active = true;
    setQr('');
    if (token) void QRCode.toDataURL(token, { width: 240, margin: 2 }).then(value => active && setQr(value));
    return () => { active = false; };
  }, [token]);
  return <article className="ec-ticket">
    <div><strong>{item.attendee_name}</strong><span className="ec-status">{statusLabel(['CANCEL_REQUESTED', 'CANCELLATION_REQUESTED', 'REFUND_PROCESSING'].includes(item.status) ? item.status : ticket?.status || item.status)}</span></div>
    {qr && <img src={qr} width="200" height="200" alt={`QR de entrada de ${item.attendee_name}`} />}
    {usable && ticket?.short_code && <p className="ec-ticket-code">{ticket.short_code}</p>}
    {ticket?.status === 'USED' && <p>Entrada já registrada. Este ingresso não pode ser reutilizado.</p>}
    {!ticket && <p>{item.status === 'PAID' ? 'O ingresso está com outro titular. O QR é acessível somente à conta autorizada.' : ['RESERVED', 'PENDING'].includes(item.status) ? 'O ingresso será disponibilizado após a confirmação.' : statusLabel(item.status)}</p>}
  </article>;
}

export function EventOrderDetails({ initialOrder, request, onUpdated }: { initialOrder: EventOrder; request: CommerceRequest; onUpdated?: (order: EventOrder) => void }) {
  const [order, setOrder] = useState(initialOrder), [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  const [cancelItem, setCancelItem] = useState('');
  const [transferItem, setTransferItem] = useState(''), [recipient, setRecipient] = useState(''), [transferToken, setTransferToken] = useState('');
  useEffect(() => { setOrder(initialOrder); setNotice(''); setError(''); }, [initialOrder]);
  const refresh = useCallback(async () => {
    const current = await request<EventOrder>(`/event-orders/${encodeURIComponent(order.id)}`);
    setOrder(current); onUpdated?.(current); return current;
  }, [order.id, request, onUpdated]);
  useEffect(() => {
    if (!pending(order)) return;
    let active = true;
    const timer = setInterval(() => {
      if (document.hidden) return;
      void request<EventOrder>(`/event-orders/${encodeURIComponent(order.id)}`).then(current => {
        if (active) { setOrder(current); setError(''); }
      }).catch(() => { if (active) setError('Não foi possível atualizar o pagamento. Seu pedido continua salvo; tente atualizar.'); });
    }, 10000);
    return () => { active = false; clearInterval(timer); };
  }, [order.id, order.status, request]);
  const performCancel = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('');
    try {
      await request(`/event-orders/${encodeURIComponent(order.id)}/items/${encodeURIComponent(cancelItem)}/cancel`, {});
      setCancelItem(''); setNotice('Solicitação registrada. Acompanhe a análise e eventual estorno; solicitar não significa dinheiro devolvido.');
      await refresh();
    } catch (error) { setError(errorText(error)); } finally { setBusy(false); }
  };
  const performTransfer = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError(''); setTransferToken('');
    try {
      const result = await request<{ claim_token: string; expires_at: string }>(`/event-orders/${encodeURIComponent(order.id)}/items/${encodeURIComponent(transferItem)}/transfer`, { recipient_email: recipient.trim() });
      if (!result.claim_token) throw new Error('Não foi possível preparar a transferência.');
      setTransferToken(result.claim_token); setNotice('Convite preparado. Compartilhe o código privado somente com o destinatário. A transferência será concluída quando ele entrar com o e-mail indicado e aceitar.');
    } catch (error) { setError(errorText(error)); } finally { setBusy(false); }
  };
  return <section className="ec-order" aria-label="Detalhes do pedido">
    <header className="ec-row"><div><h3>{order.caravan?.name || order.event_title || 'Seu pedido'}</h3><span className="ec-status" role="status">{statusLabel(order.status)}</span></div>{order.financial_access !== false && order.total_cents !== null && <strong>{money(order.total_cents)}</strong>}</header>
    <p className="ec-muted">Pedido {order.id}</p>
    {pending(order) && order.expires_at && <p>Reserva até {new Date(order.expires_at).toLocaleString('pt-BR')}. O ingresso depende da confirmação do pagamento.</p>}
    {pending(order) && order.payment?.pix_copy_paste && <div className="ec-payment">
      <h4>Pague com Pix</h4>
      <label>Pix copia e cola<textarea readOnly value={order.payment.pix_copy_paste} rows={3} /></label>
      <button type="button" onClick={() => void navigator.clipboard.writeText(order.payment!.pix_copy_paste!).then(() => setNotice('Código Pix copiado.')).catch(() => setNotice('Selecione e copie o código no campo acima.'))}>Copiar código Pix</button>
      <p>A confirmação será atualizada nesta página. Não repita a compra enquanto ela estiver pendente.</p>
    </div>}
    {pending(order) && !order.payment?.pix_copy_paste && <p>Estamos preparando ou conferindo o pagamento. Você pode voltar a este pedido em “Minhas compras”.</p>}
    {['PAYMENT_EXCEPTION', 'RECONCILIATION_REQUIRED', 'PAID_NEEDS_REVIEW'].includes(order.status) && <p>O pagamento está em análise pela organização. A confirmação de entrada aguarda essa conferência.</p>}
    {notice && <p role="status" className="ec-notice">{notice}</p>}{error && <p role="alert" className="ec-error">{error}</p>}
    <button type="button" className="ec-secondary" disabled={busy} onClick={() => { setBusy(true); void refresh().catch(e => setError(errorText(e))).finally(() => setBusy(false)); }}>{busy ? 'Atualizando…' : 'Atualizar pedido'}</button>
    <div className="ec-tickets">{order.items.map(item => <div key={item.id}>
      <TicketCard item={item} />
      {(item.can_cancel ?? (order.financial_access !== false && item.status === 'PAID' && !pending(order) && item.ticket?.status === 'PAID')) && <button type="button" className="ec-text-button" onClick={() => { setCancelItem(item.id); setTransferItem(''); }}>Solicitar cancelamento de {item.attendee_name.split(' ')[0]}</button>}
      {item.can_transfer !== false && item.ticket?.status === 'PAID' && !['CANCELED', 'CANCELLED', 'REFUNDED', 'TRANSFERRED', 'CANCELLATION_REQUESTED', 'CANCEL_REQUESTED', 'REFUND_PROCESSING'].includes(item.status) && <button type="button" className="ec-text-button" onClick={() => { setTransferItem(item.id); setRecipient(''); setTransferToken(''); setCancelItem(''); }}>Transferir ingresso</button>}
    </div>)}</div>
    {cancelItem && <form onSubmit={performCancel} className="ec-card"><h4>Solicitar cancelamento</h4><p>O pedido será analisado pela organização. Os outros participantes continuam com suas inscrições.</p><div className="ec-row"><button type="submit" disabled={busy}>Enviar solicitação</button><button type="button" className="ec-secondary" onClick={() => setCancelItem('')}>Voltar</button></div></form>}
    {transferItem && <form onSubmit={performTransfer} className="ec-card"><h4>Transferir ingresso</h4><p>O destinatário precisa entrar com este e-mail verificado e aceitar o código em “Minhas compras”. Após a conclusão, seu acesso ao ingresso anterior será revogado.</p><label>E-mail do destinatário<input type="email" value={recipient} onChange={e => setRecipient(e.target.value)} maxLength={254} required disabled={Boolean(transferToken)} /></label>{transferToken ? <label>Código privado de transferência<textarea readOnly rows={3} value={transferToken} /></label> : <button type="submit" disabled={busy}>Preparar convite</button>}<button type="button" className="ec-secondary" onClick={() => { setTransferItem(''); setTransferToken(''); }}>Fechar</button></form>}
  </section>;
}

interface CheckoutProps {
  organizationId: string; eventId: string; request: CommerceRequest; canCaravan: boolean;
  buyerId: string; buyerName?: string; buyerEmail?: string; onCompleted?: (order: EventOrder) => void;
  initialLotId?: string;
  invitation?: EventCaravanInvitation | null;
}
export function EventCheckout(props: CheckoutProps) {
  return <EventCheckoutForm key={`${props.organizationId}:${props.eventId}:${props.buyerId}:${props.invitation?.token || ''}`} {...props} />;
}

function EventCheckoutForm({ organizationId, eventId, request, canCaravan, buyerId, buyerName = '', buyerEmail = '', onCompleted, initialLotId = '', invitation = null }: CheckoutProps) {
  const [offers, setOffers] = useState<EventOffers | null>(null), [lotId, setLotId] = useState(initialLotId), [loading, setLoading] = useState(true), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [caravan, setCaravan] = useState(false), [caravanName, setCaravanName] = useState(''), [origin, setOrigin] = useState(''), [alsoAttending, setAlsoAttending] = useState(false);
  const [caravans, setCaravans] = useState<EventCaravan[]>([]), [caravanId, setCaravanId] = useState('');
  const [participants, setParticipants] = useState<EventParticipant[]>([{ name: buyerName, email: buyerEmail }]);
  const [quantityText, setQuantityText] = useState('2');
  const [shareName, setShareName] = useState(false);
  const [buyerCpf, setBuyerCpf] = useState(''), [buyerPhone, setBuyerPhone] = useState(''), [reviewed, setReviewed] = useState(false), [busy, setBusy] = useState(false), [order, setOrder] = useState<EventOrder | null>(null);
  const [uncertain, setUncertain] = useState(false), [hasDraft, setHasDraft] = useState(false);
  const [dirty, setDirty] = useState(false), [draftReady, setDraftReady] = useState(false);
  const intent = useRef<{ key: string; body: Record<string, unknown>; offer: EventOffer; total: number } | null>(null);
  const draftKey = `faithhub:event-draft:${organizationId}:${eventId}:${buyerId}`;
  const pendingKey = `${draftKey}:pending-intent`;
  const invited = Boolean(invitation && (!uncertain || intent.current?.body.caravan_invite_token === invitation.token));
  const selected = offers?.offers.find(offer => offer.lot_id === lotId) || (uncertain ? intent.current?.offer : undefined);
  const minSize = Math.max(2, offers?.caravan_rules?.min_size || 2), maxSize = Math.min(100, offers?.caravan_rules?.max_size || offers?.max_quantity || 100);
  const total = uncertain && intent.current ? intent.current.total : selected ? participantTotal(selected, participants.length, caravan, offers?.caravan_rules) : 0;
  const buyerDocumentRequired = total > 0 && offers?.buyer_document_required === true;
  const refreshOffers = useCallback(async (showNotice = false) => {
    const current = await request<EventOffers>(`/events/${encodeURIComponent(eventId)}/offers`);
    setOffers(current); setLotId(id => current.offers.some(item => item.lot_id === id) ? id : current.offers[0]?.lot_id || '');
    if (showNotice) { setReviewed(false); setNotice('A oferta foi atualizada. Confira lote, vagas e total antes de confirmar novamente.'); }
    return current;
  }, [eventId, request]);
  useEffect(() => { let alive = true; setLoading(true); void refreshOffers().catch(e => alive && setError(errorText(e))).finally(() => alive && setLoading(false)); return () => { alive = false; }; }, [refreshOffers]);
  useEffect(() => {
    if (!canCaravan) return;
    let active = true;
    void request<EventCaravan[]>('/event-caravans/me').then(groups => { if (active && Array.isArray(groups)) setCaravans(groups.filter(group => group.event_id === eventId && group.status === 'ACTIVE' && group.mode !== 'INDIVIDUAL')); }).catch(() => {});
    return () => { active = false; };
  }, [canCaravan, eventId, request]);
  useEffect(() => {
    setDirty(false); setDraftReady(false);
    try { const exists = Boolean(sessionStorage.getItem(draftKey)); setHasDraft(exists); if (exists && !sessionStorage.getItem(pendingKey)) restoreDraft(); } catch { /* Private browsing may deny storage. */ }
    setDraftReady(true);
  }, [draftKey, pendingKey, invitation?.token]);
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(pendingKey) || 'null');
      if (!saved?.key || saved.body?.organization_id !== organizationId || saved.body?.event_id !== eventId || !Array.isArray(saved.body.participants) || saved.body.participants.length > 100 || !saved.offer || !Number.isInteger(saved.total)) return;
      intent.current = saved; setUncertain(true); setParticipants(saved.body.participants); setLotId(saved.body.lot_id);
      setCaravan(Boolean(saved.body.caravan)); setCaravanId(saved.body.caravan?.id || ''); setCaravanName(saved.body.caravan?.name || ''); setOrigin(saved.body.caravan?.origin || '');
      setBuyerCpf(saved.body.buyer?.cpf || ''); setBuyerPhone(saved.body.buyer?.phone || '');
      setShareName(saved.body.share_name_with_coordinator === true);
      setNotice('Há uma tentativa anterior neste navegador. Consulte o mesmo pedido antes de iniciar uma nova compra.');
    } catch { /* Unavailable or invalid browser state cannot authorize a purchase. */ }
  }, [organizationId, eventId, pendingKey]);
  const updateParticipant = (index: number, field: 'name' | 'email', value: string) => { setReviewed(false); setParticipants(list => list.map((item, at) => at === index ? { ...item, [field]: value } : item)); };
  const changeQuantity = (quantity: number) => {
    const count = Math.max(minSize, Math.min(maxSize, Math.trunc(quantity) || minSize));
    setQuantityText(String(count));
    setParticipants(list => Array.from({ length: count }, (_, index) => list[index] || { name: '' })); setReviewed(false);
  };
  useEffect(() => { setQuantityText(String(participants.length)); }, [participants.length]);
  const saveDraft = () => {
    try { sessionStorage.setItem(draftKey, JSON.stringify({ caravan, caravanId, caravanName, origin, alsoAttending, participants, lotId, invitationToken: invitation?.token || '', shareName })); setNotice('Rascunho salvo neste navegador. Ele não reserva vagas nem preço.'); setHasDraft(true); }
    catch { setNotice('Não foi possível salvar neste navegador. Mantenha a página aberta para continuar.'); }
  };
  const restoreDraft = () => {
    try {
      const draft = JSON.parse(sessionStorage.getItem(draftKey) || '{}');
      if ((draft.invitationToken || '') !== (invitation?.token || '')) { setNotice('Este rascunho pertence a outra modalidade de compra. Acesse a inscrição correspondente para recuperá-lo.'); return; }
      if (Array.isArray(draft.participants) && draft.participants.length <= 100 && draft.participants.every((p: EventParticipant) => typeof p.name === 'string')) {
        setCaravan(Boolean(draft.caravan)); setCaravanId(String(draft.caravanId || '')); setCaravanName(String(draft.caravanName || '').slice(0, 100)); setOrigin(String(draft.origin || '').slice(0, 120));
        setAlsoAttending(Boolean(draft.alsoAttending)); setParticipants(draft.caravan ? draft.participants : draft.participants.slice(0, 1)); setLotId(String(draft.lotId || '')); setReviewed(false); setNotice('Rascunho recuperado. Confira a disponibilidade atual.');
        setShareName(draft.shareName === true);
      }
    } catch { setNotice('Não foi possível recuperar o rascunho.'); }
  };
  useEffect(() => {
    if (!draftReady || !dirty || order || busy || uncertain) return;
    try { sessionStorage.setItem(draftKey, JSON.stringify({ caravan, caravanId, caravanName, origin, alsoAttending, participants, lotId, invitationToken: invitation?.token || '', shareName })); setHasDraft(true); }
    catch { setNotice('Não foi possível salvar o rascunho neste navegador. Mantenha a página aberta para continuar.'); }
  }, [draftReady, dirty, order, busy, uncertain, draftKey, caravan, caravanId, caravanName, origin, alsoAttending, participants, lotId, invitation?.token, shareName]);
  const submit = async (event: FormEvent) => {
    event.preventDefault(); if ((!selected && !intent.current) || busy) return;
    if (!intent.current && !reviewed) return;
    if (!intent.current && buyerDocumentRequired && !validBuyerCpf(buyerCpf)) {
      setError('Informe um CPF válido do comprador para emitir o pagamento.'); return;
    }
    setBusy(true); setError(''); setNotice('');
    if (!intent.current) {
      const key = crypto.randomUUID();
      intent.current = { key, offer: selected!, total, body: { organization_id: organizationId, event_id: eventId, lot_id: selected!.lot_id, offer_version: selected!.offer_version,
        participants: participants.map(p => ({ name: p.name.trim(), ...(p.email?.trim() ? { email: p.email.trim() } : {}) })),
        ...(invited && invitation ? { caravan_invite_token: invitation.token, share_name_with_coordinator: shareName } : caravan ? { caravan: { ...(caravanId ? { id: caravanId } : {}), name: caravanName.trim(), origin: origin.trim() } } : {}),
        buyer: { name: buyerName, ...(buyerDocumentRequired ? { cpf: buyerCpfDigits(buyerCpf) } : {}), phone: buyerPhone.replace(/\D/g, '') }, idempotency_key: key } };
      try { sessionStorage.setItem(pendingKey, JSON.stringify(intent.current)); } catch { /* The in-memory intention still protects immediate retries. */ }
    }
    try {
      const result = await request<EventOrder>('/event-orders', intent.current.body);
      if (!result.id || !Array.isArray(result.items)) throw new Error('Resposta incompleta. Consulte suas compras antes de tentar uma nova inscrição.');
      setOrder(result); setUncertain(false); setDirty(false); intent.current = null; try { sessionStorage.removeItem(draftKey); sessionStorage.removeItem(pendingKey); } catch { /* no storage */ } onCompleted?.(result);
    } catch (error) {
      if (error instanceof CommerceError && ((error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429) || error.code === 'EVENT_PAYMENT_UNAVAILABLE')) {
        intent.current = null; setUncertain(false);
        try { sessionStorage.removeItem(pendingKey); } catch { /* no storage */ }
        if (error.status === 409) await refreshOffers(true).catch(() => {});
      } else { setUncertain(true); }
      setError(errorText(error));
    } finally { setBusy(false); }
  };
  if (order) return <EventOrderDetails initialOrder={order} request={request} />;
  if (loading) return <p role="status">Consultando ingressos disponíveis…</p>;
  if (!offers && !uncertain) return <div><p role="alert" className="ec-error">{error}</p><button type="button" onClick={() => { setLoading(true); void refreshOffers().catch(e => setError(errorText(e))).finally(() => setLoading(false)); }}>Tentar novamente</button></div>;
  if ((!offers?.can_checkout || !offers?.offers.length) && !uncertain) return <p>As inscrições não estão disponíveis no momento. Quem já comprou pode acessar “Minhas compras”.</p>;
  return <form className="ec-checkout" onSubmit={submit} onChange={() => setDirty(true)} aria-busy={busy}>
    {notice && <p className="ec-notice" role="status">{notice}</p>}{error && <p role="alert" className="ec-error">{error}</p>}
    {uncertain && <p className="ec-notice">Não foi possível confirmar a resposta. Tente novamente com a mesma intenção ou consulte “Minhas compras”. Não inicie outra compra para substituir este pedido.</p>}
    {!uncertain && caravan && !canCaravan && <p className="ec-notice">Novas compras por caravana estão indisponíveis. Seu rascunho permanece preservado neste navegador.</p>}
    <fieldset disabled={busy || uncertain || (caravan && !canCaravan)}>
      <legend>Seu ingresso</legend>
      <label>Categoria e lote<select value={lotId} onChange={e => { setLotId(e.target.value); setReviewed(false); }}>{offers?.offers.map(offer => <option key={offer.lot_id} value={offer.lot_id} disabled={offer.available_capacity <= 0}>{offer.category_name ? `${offer.category_name} · ` : ''}{offer.name} — {money(offer.price_cents)}</option>)}</select></label>
      {selected && <p className="ec-muted">{selected.available_capacity} vagas disponíveis neste lote. A reserva começa na confirmação.</p>}
      {canCaravan && !invited && offers?.caravan_enabled && <label className="ec-check"><input type="checkbox" checked={caravan} onChange={e => { const value = e.target.checked; setCaravan(value); setReviewed(false); setAlsoAttending(false); setParticipants(value ? Array.from({ length: minSize }, () => ({ name: '' })) : [{ name: buyerName, email: buyerEmail }]); }} />Comprar para uma caravana</label>}
      {caravan && <div className="ec-card">{caravans.length > 0 && <label>Caravana<select value={caravanId} onChange={e => { const id = e.target.value, group = caravans.find(group => group.id === id); setCaravanId(id); setCaravanName(group?.name || ''); setOrigin(group?.origin || ''); setReviewed(false); }}><option value="">Criar nova caravana</option>{caravans.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}</select></label>}<label>Nome da caravana<input value={caravanName} onChange={e => { setCaravanName(e.target.value); setReviewed(false); }} maxLength={100} required readOnly={Boolean(caravanId)} /></label><label>Cidade ou origem (opcional)<input value={origin} onChange={e => setOrigin(e.target.value)} maxLength={120} readOnly={Boolean(caravanId)} /></label><label>Quantidade de participantes<input type="number" value={quantityText} min={minSize} max={maxSize} onChange={e => { setQuantityText(e.target.value); const n = Number(e.target.value); if (Number.isInteger(n) && n >= minSize && n <= maxSize) changeQuantity(n); }} onBlur={() => changeQuantity(Number(quantityText))} required /></label><label className="ec-check"><input type="checkbox" checked={alsoAttending} onChange={e => { setAlsoAttending(e.target.checked); setParticipants(list => list.map((p, i) => i === 0 ? e.target.checked ? { name: buyerName, email: buyerEmail } : { name: '' } : p)); setReviewed(false); }} />Também vou participar</label><p className="ec-muted">Você é o responsável pela compra. Cada participante recebe um ingresso; não é necessário criar conta para todos.</p>{caravanId && <p>Este pedido será acrescentado à caravana. As condições dos pedidos anteriores permanecem preservadas.</p>}</div>}
      <div className="ec-participants">{participants.map((participant, index) => <div className="ec-card" key={index}><h4>{caravan ? `Participante ${index + 1}` : 'Participante'}</h4><label>{invited ? 'Seu nome completo no ingresso' : 'Nome completo'}<input autoComplete={caravan ? 'off' : 'name'} value={participant.name} onChange={e => updateParticipant(index, 'name', e.target.value)} maxLength={160} required /></label><label>{invited ? 'E-mail verificado da sua conta' : 'E-mail do participante (opcional)'}<input type="email" value={participant.email || ''} onChange={e => updateParticipant(index, 'email', e.target.value)} maxLength={254} readOnly={invited} /></label></div>)}</div>
      {invited && <div className="ec-card"><label className="ec-check"><input type="checkbox" checked={shareName} onChange={event => { setShareName(event.target.checked); setReviewed(false); }} />Compartilhar meu nome do ingresso com o responsável pela caravana</label><p className="ec-muted">Esta escolha é opcional. Ao autorizar, o responsável verá seu nome, a situação da inscrição e a entrada no evento. Contatos, valores e QR continuam privados.</p></div>}
      {total > 0 && <div className="ec-card"><h4>Sobre o pagamento</h4><p>A igreja é a organizadora do evento. O Faith Hubs intermedeia o recebimento da compra.</p>{buyerDocumentRequired && <><label>CPF do comprador<input inputMode="numeric" autoComplete="off" value={formatBuyerCpf(buyerCpf)} onChange={event => { setBuyerCpf(buyerCpfDigits(event.target.value)); setReviewed(false); setError(''); }} maxLength={14} required /></label><p className="ec-muted">Usado para identificar o pagamento. Não é necessário informar o CPF dos participantes. O CPF não é salvo no rascunho.</p></>}</div>}
      <div className="ec-summary"><div className="ec-row"><span>{participants.length} {participants.length === 1 ? 'ingresso' : 'ingressos'} × {money(selected?.price_cents || 0)}</span><strong>{total === 0 ? 'Gratuito' : money(total)}</strong></div>{selected && total < selected.price_cents * participants.length && <p>Benefício de grupo aplicado: {money(selected.price_cents * participants.length - total)}.</p>}<p>{selected?.name} · {invited && invitation ? invitation.caravan.name : caravan ? caravanName || 'Sua caravana' : 'Compra individual'}</p></div>
      <label className="ec-check"><input type="checkbox" checked={reviewed} onChange={e => setReviewed(e.target.checked)} required />Conferi participantes, lote e valor total.</label>
      <div className="ec-row"><button type="button" className="ec-secondary" onClick={saveDraft}>Salvar rascunho</button>{hasDraft && <button type="button" className="ec-text-button" onClick={restoreDraft}>Recuperar rascunho</button>}</div>
      {hasDraft && <p className="ec-autosave" role="status">Seu rascunho é salvo automaticamente neste navegador, sem reservar vagas ou preço.</p>}
    </fieldset>
    <button type="submit" disabled={busy || (!selected && !uncertain) || (!reviewed && !uncertain) || (!uncertain && caravan && !canCaravan) || (!uncertain && total > 0 && !offers?.payment_methods.includes('PIX'))}>{busy ? 'Processando…' : uncertain ? 'Consultar / repetir esta intenção' : total === 0 ? 'Confirmar inscrição gratuita' : `Reservar e pagar ${money(total)} com Pix`}</button>
    {total > 0 && !uncertain && !offers?.payment_methods.includes('PIX') && <p>As vendas pagas deste evento ainda não estão disponíveis.</p>}
  </form>;
}

export function EventOrders({ request, eventId, onLoaded, onCaravansLoaded, canIndividualCaravan = false }: { request: CommerceRequest; eventId?: string; onLoaded?: (orders: EventOrder[]) => void; onCaravansLoaded?: (groups: EventCaravan[]) => void; canIndividualCaravan?: boolean }) {
  const [orders, setOrders] = useState<EventOrder[]>([]), [selected, setSelected] = useState<EventOrder | null>(null), [loading, setLoading] = useState(true), [error, setError] = useState('');
  const [groups, setGroups] = useState<EventCaravan[]>([]), [groupFilter, setGroupFilter] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const result = await request<EventOrder[] | { orders: EventOrder[] }>('/event-orders/me');
      const list = Array.isArray(result) ? result : result.orders;
      if (!Array.isArray(list)) throw new Error('Não foi possível carregar suas compras.');
      setOrders(eventId ? list.filter(order => order.event_id === eventId) : list);
      onLoaded?.(list);
      const caravans = await request<EventCaravan[]>('/event-caravans/me');
      if (Array.isArray(caravans)) { setGroups(eventId ? caravans.filter(group => group.event_id === eventId) : caravans); onCaravansLoaded?.(caravans); }
    } catch (error) { setError(errorText(error)); } finally { setLoading(false); }
  }, [eventId, request, onLoaded, onCaravansLoaded]);
  useEffect(() => { void load(); }, [load]);
  if (selected) return <section className="ec-orders"><button type="button" className="ec-text-button" onClick={() => { setSelected(null); void load(); }}>← Voltar às compras</button><EventOrderDetails initialOrder={selected} request={request} /></section>;
  const individualGroup = groups.find(group => group.id === groupFilter && group.mode === 'INDIVIDUAL');
  return <section className="ec-orders" aria-label="Minhas compras">
    <div className="ec-row"><h3>Minhas compras e caravanas</h3><button type="button" className="ec-secondary" onClick={() => void load()} disabled={loading}>Atualizar</button></div>
    {groups.length > 0 && <div className="ec-group-list"><h4>Minhas caravanas</h4><button type="button" className="ec-secondary" aria-pressed={!groupFilter} onClick={() => setGroupFilter('')}>Todos os pedidos</button>{groups.map(group => {
      const count = Number(group.participants_count) || 0, entries = Number(group.checked_in_count) || 0;
      return <button type="button" className="ec-secondary" key={group.id} aria-pressed={groupFilter === group.id} onClick={() => setGroupFilter(group.id)}><strong>{group.name}</strong><span>{count} {count === 1 ? 'participante' : 'participantes'} · {entries} {entries === 1 ? 'entrada registrada' : 'entradas registradas'}</span>{group.mode === 'INDIVIDUAL' && <span>Pagamentos individuais</span>}</button>;
    })}</div>}
    {loading && <p role="status">Carregando compras…</p>}{error && <p role="alert" className="ec-error">{error}</p>}
    {individualGroup && <EventCaravanPanel key={individualGroup.id} groupId={individualGroup.id} request={request} canInvite={canIndividualCaravan} />}
    {!loading && !error && orders.length === 0 && !individualGroup && <p>Nenhuma compra encontrada para esta conta.</p>}
    {orders.filter(order => !groupFilter || order.caravan?.id === groupFilter).map(order => <button type="button" className="ec-order-link" key={order.id} onClick={() => setSelected(order)}><span><strong>{order.caravan?.name || order.event_title || 'Inscrição'}</strong><span>{order.items?.length || 0} {order.items?.length === 1 ? 'participante' : 'participantes'} · {statusLabel(order.status)}</span></span><strong>{order.financial_access !== false && order.total_cents !== null ? money(order.total_cents) : 'Ver ingresso'} →</strong></button>)}
    <EventTransferAcceptance request={request} onAccepted={load} />
  </section>;
}

function EventTransferAcceptance({ request, onAccepted }: { request: CommerceRequest; onAccepted: () => Promise<void> }) {
  const [token, setToken] = useState(''), [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  return <details className="ec-card"><summary>Recebi um código de transferência</summary><form className="ec-checkout" onSubmit={event => {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    void request('/event-transfers/accept', { token: token.trim() }).then(async () => { setToken(''); setNotice('Transferência concluída. Seu ingresso está disponível nesta conta.'); await onAccepted(); }).catch(error => setError(errorText(error))).finally(() => setBusy(false));
  }}><p>Entre com o e-mail indicado pelo remetente. O código é privado; não o publique na página do evento.</p><label>Código de transferência<input value={token} autoComplete="off" onChange={e => setToken(e.target.value)} maxLength={200} required /></label><button type="submit" disabled={busy}>{busy ? 'Conferindo…' : 'Aceitar transferência'}</button>{error && <p role="alert" className="ec-error">{error}</p>}{notice && <p role="status" className="ec-notice">{notice}</p>}</form></details>;
}
