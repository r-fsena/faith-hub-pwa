import { useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import { useBranding } from '../context/BrandingContext';
import { commerceClient } from '../event-commerce/client';
import { EventOrders } from '../event-commerce/EventCommerce';

/** Existing purchases stay available independently of the controls for new sales. */
export function EventPurchaseHistory({ onBack }: { onBack: () => void }) {
  const { user, isAuthenticated } = useAuth();
  const { branding, selectedCampus, isResolved } = useBranding();
  const organizationId = isResolved ? branding.organization_id : '';
  const campusId = selectedCampus?.id;
  const request = useMemo(() => organizationId ? commerceClient(organizationId, campusId) : null, [organizationId, campusId]);
  const scope = `${organizationId}:${campusId || ''}:${user?.userId || ''}`;

  return <section className="pwa-content" aria-label="Meus ingressos">
    <button type="button" className="ec-text-button" onClick={onBack}>← Voltar</button>
    <header><h2>Meus ingressos</h2><p>Consulte suas compras, ingressos e caravanas já criadas.</p></header>
    {!isAuthenticated || !user
      ? <p>Entre com a conta utilizada na compra para consultar seus ingressos.</p>
      : !request
        ? <p role="status">Carregando sua comunidade…</p>
        : <EventOrders key={scope} request={request} canIndividualCaravan={false} />}
  </section>;
}
