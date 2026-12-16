import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { CommerceError, statusLabel } from './types';
import type { CommerceRequest, EventCaravanInvitation, EventCaravanPanelData } from './types';
import './event-commerce.css';

const errorText = (error: unknown) => error instanceof Error ? error.message : 'Não foi possível concluir. Tente novamente.';
const date = (value: string) => new Date(value).toLocaleString('pt-BR');
export function caravanInviteToken(value: string): string {
  let token = value.trim();
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
    try { const url = new URL(token); if (!['https:', 'http:'].includes(url.protocol)) throw Error(); token = url.searchParams.get('caravana') || ''; } catch { token = ''; }
  }
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new Error('Cole o link de adesão ou o código de convite enviado pelo responsável.');
  return token;
}

export function EventCaravanInvitationGate({ organizationId, eventId, request, initialToken = '', allowManual = false, buyerId, onTokenChange, children }: {
  organizationId: string; eventId: string; request: CommerceRequest; initialToken?: string; allowManual?: boolean;
  buyerId?: string;
  onTokenChange?: (token: string) => void;
  children: (invitation: EventCaravanInvitation | null) => ReactNode;
}) {
  const [token, setToken] = useState(initialToken), [input, setInput] = useState(''), [invitation, setInvitation] = useState<EventCaravanInvitation | null>(null);
  const [loading, setLoading] = useState(Boolean(initialToken)), [error, setError] = useState('');
  const [recoveryToken, setRecoveryToken] = useState('');
  useEffect(() => { setToken(initialToken); }, [initialToken]);
  useEffect(() => {
    if (!token) { setInvitation(null); setLoading(false); setError(''); return; }
    let active = true; setLoading(true); setError(''); setInvitation(null);
    let clean: string;
    try { clean = caravanInviteToken(token); } catch (error) { setError(errorText(error)); setLoading(false); return; }
    void request<Omit<EventCaravanInvitation, 'token'>>(`/event-caravans/invitations/${encodeURIComponent(clean)}?event_id=${encodeURIComponent(eventId)}`).then(result => {
      if (result.organization_id !== organizationId || result.event_id !== eventId || result.caravan?.mode !== 'INDIVIDUAL') throw new Error('Este convite não corresponde a este evento.');
      if (active) setInvitation({ ...result, token: clean });
    }).catch(error => { if (active) setError(errorText(error)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token, organizationId, eventId, request]);
  useEffect(() => {
    setRecoveryToken('');
    if (!error || !buyerId || !token) return;
    try { const clean = caravanInviteToken(token), saved = JSON.parse(sessionStorage.getItem(`faithhub:event-draft:${organizationId}:${eventId}:${buyerId}:pending-intent`) || 'null'); if (saved?.body?.organization_id === organizationId && saved.body.event_id === eventId && saved.body.caravan_invite_token === clean) setRecoveryToken(clean); } catch { /* No matching local intention to recover. */ }
  }, [error, buyerId, token, organizationId, eventId]);
  const clear = () => {
    setToken(''); setInput(''); setError(''); setInvitation(null); setLoading(false); onTokenChange?.('');
    if (typeof window !== 'undefined') { const url = new URL(window.location.href); if (url.searchParams.has('caravana')) { url.searchParams.delete('caravana'); window.history.replaceState(window.history.state, '', url); } }
  };
  return <div className="ec-invitation-journey">
    {allowManual && !token && <details className="ec-card ec-invite-entry"><summary>Tenho um convite de caravana</summary><form className="ec-checkout" onSubmit={event => { event.preventDefault(); try { const clean = caravanInviteToken(input); setToken(clean); onTokenChange?.(clean); } catch (error) { setError(errorText(error)); } }}><label>Link ou código do convite<input value={input} onChange={event => setInput(event.target.value)} maxLength={2048} required autoComplete="off" /></label><button type="submit">Conferir convite</button></form></details>}
    {loading && <p role="status" className="ec-notice">Conferindo o convite da caravana…</p>}
    {error && <section className="ec-card"><p role="alert" className="ec-error">{error}</p><p>O convite não garante vagas. Você pode consultar suas compras ou continuar com uma inscrição sem este vínculo.</p><button type="button" className="ec-secondary" onClick={clear}>Continuar sem este convite</button></section>}
    {invitation && <section className="ec-invitation-card"><span className="ec-eyebrow">CONVITE DE CARAVANA</span><h3>{invitation.caravan.name}</h3>{invitation.caravan.origin && <p>{invitation.caravan.origin}</p>}<p>Cada integrante faz sua inscrição e paga seu próprio ingresso. Confira o lote e o preço antes de confirmar.</p><p className="ec-muted">Convite válido até {date(invitation.expires_at)}. A disponibilidade é conferida na compra.</p><button type="button" className="ec-text-button" onClick={clear}>Participar sem este convite</button></section>}
    {!loading && !error && children(invitation)}
    {!loading && error && recoveryToken && <><p className="ec-notice">Há uma tentativa anterior neste navegador. Consulte a mesma compra antes de iniciar outra inscrição.</p>{children({ token: recoveryToken, organization_id: organizationId, event_id: eventId, expires_at: '', caravan: { id: '', name: 'Caravana do convite', mode: 'INDIVIDUAL' } })}</>}
  </div>;
}

export function EventCaravanOrganizer({ organizationId, eventId, request, enabled, onCreated }: {
  organizationId: string; eventId: string; request: CommerceRequest; enabled: boolean; onCreated?: (group: EventCaravanPanelData) => void;
}) {
  const [name, setName] = useState(''), [origin, setOrigin] = useState(''), [group, setGroup] = useState<EventCaravanPanelData | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [uncertain, setUncertain] = useState(false);
  const intention = useRef<Record<string, unknown> | null>(null);
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('');
    if (!intention.current) intention.current = { organization_id: organizationId, event_id: eventId, mode: 'INDIVIDUAL', name: name.trim(), origin: origin.trim(), idempotency_key: crypto.randomUUID() };
    try {
      const result = await request<EventCaravanPanelData>('/event-caravans', intention.current);
      if (!result.id || result.mode !== 'INDIVIDUAL') throw Error('A resposta foi incompleta. Consulte suas caravanas antes de criar outra.');
      setGroup(result); intention.current = null; setUncertain(false); onCreated?.(result);
    } catch (error) {
      if (error instanceof CommerceError && error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429) { intention.current = null; setUncertain(false); }
      else setUncertain(true);
      setError(errorText(error));
    } finally { setBusy(false); }
  };
  if (group) return <EventCaravanPanel groupId={group.id} request={request} canInvite={enabled} initialGroup={group} />;
  if (!enabled) return <p>Novas caravanas com pagamentos individuais não estão disponíveis. Os grupos existentes continuam acessíveis em “Minhas compras”.</p>;
  return <form className="ec-checkout ec-card" onSubmit={submit}>
    <div><span className="ec-eyebrow">ORGANIZAR O GRUPO</span><h3>Uma caravana, cada pessoa com sua compra</h3><p>Crie o grupo e compartilhe um convite. Os integrantes escolhem seu ingresso e pagam individualmente; você acompanha os totais autorizados.</p></div>
    <p className="ec-muted">Criar o grupo não reserva vagas nem concede desconto. Para pagar por várias pessoas de uma vez, use a compra por caravana na inscrição.</p>
    {error && <p role="alert" className="ec-error">{error}</p>}
    {uncertain && <p role="status" className="ec-notice">Não foi possível confirmar a resposta. Repita esta tentativa ou consulte suas caravanas antes de criar outra.</p>}
    <fieldset disabled={busy || uncertain}><label>Nome da caravana<input value={name} onChange={event => setName(event.target.value)} maxLength={160} required /></label><label>Cidade ou origem (opcional)<input value={origin} onChange={event => setOrigin(event.target.value)} maxLength={160} /></label></fieldset>
    <button type="submit" disabled={busy}>{busy ? 'Criando…' : uncertain ? 'Repetir esta tentativa' : 'Criar caravana'}</button>
  </form>;
}

export function EventCaravanPanel({ groupId, request, canInvite, initialGroup }: {
  groupId: string; request: CommerceRequest; canInvite: boolean; initialGroup?: EventCaravanPanelData;
}) {
  const [group, setGroup] = useState<EventCaravanPanelData | null>(initialGroup || null), [loading, setLoading] = useState(!initialGroup), [busy, setBusy] = useState(false);
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [days, setDays] = useState('7');
  const [link, setLink] = useState<{ invite_id: string; token: string; join_url: string; expires_at: string } | null>(null);
  const refresh = useCallback(async () => { const result = await request<EventCaravanPanelData>(`/event-caravans/${encodeURIComponent(groupId)}`); setGroup(result); return result; }, [groupId, request]);
  useEffect(() => { let active = true; setLink(null); setError(''); setNotice(''); setGroup(initialGroup || null); setLoading(!initialGroup); void refresh().catch(error => { if (active) setError(errorText(error)); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, [groupId, initialGroup, refresh]);
  const generate = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      const result = await request<{ invite_id: string; token: string; join_url: string; expires_at: string }>(`/event-caravans/${encodeURIComponent(groupId)}/invites`, { expires_at: new Date(Date.now() + Number(days) * 86400000).toISOString() });
      const url = new URL(result.join_url);
      if (!['https:', 'http:'].includes(url.protocol) || !result.invite_id || !result.token) throw Error('Não foi possível preparar o link. Atualize a caravana.');
      setLink(result); setNotice('Link preparado. Compartilhe com quem deseja participar da caravana.'); await refresh();
    } catch (error) { setError(errorText(error)); } finally { setBusy(false); }
  };
  const revoke = async (inviteId: string) => {
    setBusy(true); setError(''); setNotice('');
    try {
      await request(`/event-caravans/${encodeURIComponent(groupId)}/invites/${encodeURIComponent(inviteId)}/revoke`, {});
      if (link?.invite_id === inviteId) setLink(null);
      setNotice('Convite revogado. Compras já realizadas continuam preservadas.'); await refresh();
    } catch (error) { setError(errorText(error)); } finally { setBusy(false); }
  };
  if (loading) return <p role="status">Carregando sua caravana…</p>;
  if (!group) return <section className="ec-caravan-panel"><p role="alert" className="ec-error">{error || 'Não foi possível carregar a caravana.'}</p><button type="button" className="ec-secondary" disabled={busy} onClick={() => { setBusy(true); setError(''); void refresh().catch(error => setError(errorText(error))).finally(() => setBusy(false)); }}>{busy ? 'Carregando…' : 'Tentar carregar novamente'}</button></section>;
  const numbers = [
    ['Confirmados', group.counts.confirmed], ['Aguardando pagamento', group.counts.pending], ['Entradas registradas', group.counts.checked_in], ['Cancelados', group.counts.cancelled], ['Em análise', group.counts.review],
  ];
  return <section className="ec-caravan-panel" aria-label="Acompanhamento da caravana">
    <header className="ec-row"><div><span className="ec-eyebrow">PAGAMENTOS INDIVIDUAIS</span><h3>{group.name}</h3>{group.origin && <p className="ec-muted">{group.origin}</p>}</div><button type="button" className="ec-secondary" disabled={busy} onClick={() => { setBusy(true); void refresh().catch(error => setError(errorText(error))).finally(() => setBusy(false)); }}>Atualizar caravana</button></header>
    {error && <p role="alert" className="ec-error">{error}</p>}{notice && <p role="status" className="ec-notice">{notice}</p>}
    <dl className="ec-caravan-counts">{numbers.map(([label, count]) => <div key={String(label)}><dt>{label}</dt><dd>{Number(count) || 0}</dd></div>)}</dl>
    <section className="ec-card"><h4>Participantes que compartilharam o nome</h4>{group.participants.length > 0 ? <ul className="ec-caravan-participants">{group.participants.map((participant, index) => <li key={index}><strong>{participant.display_name}</strong><span>{participant.checked_in ? 'Entrada registrada' : statusLabel(participant.registration_status)}</span></li>)}</ul> : <p>Nenhum nome compartilhado até o momento.</p>}{group.anonymous_participants_count > 0 && <p className="ec-muted">{group.anonymous_participants_count} {group.anonymous_participants_count === 1 ? 'participante não compartilhou o nome' : 'participantes não compartilharam o nome'}.</p>}{group.truncated && <p className="ec-muted">A lista mostra os participantes mais recentes. Os totais consideram a caravana inteira.</p>}</section>
    {canInvite && group.status === 'ACTIVE' && <form className="ec-checkout ec-card" onSubmit={generate}><h4>Convidar integrantes</h4><p>O link abre a página do evento. Cada pessoa se identifica e faz sua própria compra.</p><label>Validade do convite<select value={days} onChange={event => setDays(event.target.value)} disabled={busy}><option value="1">1 dia</option><option value="7">7 dias</option><option value="30">30 dias</option></select></label><button type="submit" disabled={busy}>{busy ? 'Aguarde…' : 'Gerar link de adesão'}</button>{link && <><label>Link para compartilhar<input value={link.join_url} readOnly /></label><button type="button" className="ec-secondary" onClick={() => void navigator.clipboard.writeText(link.join_url).then(() => setNotice('Link copiado.')).catch(() => setNotice('Selecione e copie o link no campo acima.'))}>Copiar link</button><p className="ec-muted">Válido até {date(link.expires_at)}.</p></>}</form>}
    {(group.invitations || []).length > 0 && <section className="ec-card"><h4>Convites gerados</h4><ul className="ec-caravan-invitations">{group.invitations.map(invite => <li key={invite.invite_id}><span>{invite.revoked_at ? 'Revogado' : new Date(invite.expires_at).getTime() <= Date.now() ? 'Encerrado' : 'Ativo'} · validade {date(invite.expires_at)}</span>{!invite.revoked_at && new Date(invite.expires_at).getTime() > Date.now() && <button type="button" className="ec-text-button" disabled={busy} onClick={() => void revoke(invite.invite_id)}>Revogar convite</button>}</li>)}</ul><p className="ec-muted">Revogar um convite impede novas adesões por ele; os ingressos já adquiridos continuam válidos.</p></section>}
  </section>;
}
