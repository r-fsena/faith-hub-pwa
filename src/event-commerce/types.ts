export interface EventOffer {
  lot_id: string;
  name: string;
  category_id?: string;
  category_name?: string;
  price_cents: number;
  available_capacity: number;
  offer_version: string;
}
export interface EventOffers {
  event_id: string;
  offers: EventOffer[];
  caravan_enabled: boolean;
  caravan_individual_enabled?: boolean;
  can_checkout: boolean;
  payment_methods: string[];
  buyer_document_required?: boolean;
  caravan_rules?: { min_size: number; max_size: number; discount_percent?: number; discount_bps?: number };
  buyer_limit?: number;
  max_quantity?: number;
}
export interface EventParticipant { name: string; email?: string; cpf?: string; phone?: string }
export interface EventCaravan { id: string; name: string; origin?: string; event_id: string; status: string; mode?: 'CENTRAL' | 'INDIVIDUAL'; participants_count: number; checked_in_count: number }
export interface EventCaravanInvitation {
  token: string; organization_id: string; event_id: string; expires_at: string;
  caravan: { id: string; name: string; origin?: string; mode: 'INDIVIDUAL' };
  min_size?: number; max_size?: number;
}
export interface EventCaravanPanelData {
  id: string; organization_id: string; event_id: string; name: string; origin?: string; mode: 'INDIVIDUAL'; status: string;
  counts: { pending: number; confirmed: number; checked_in: number; cancelled: number; review: number };
  participants: { display_name: string; registration_status: string; checked_in: boolean }[];
  anonymous_participants_count: number; truncated?: boolean;
  invitations: { invite_id: string; expires_at: string; revoked_at: string | null }[];
}
export interface EventOrderItem {
  id: string;
  attendee_name: string;
  attendee_email?: string;
  status: string;
  amount_cents: number | null;
  can_transfer?: boolean;
  can_cancel?: boolean;
  cancellation_requested?: boolean;
  ticket: { id: string; qrcode_token?: string; short_code?: string; status: string } | null;
}
export interface EventOrder {
  id: string;
  event_id?: string;
  event_title?: string;
  status: string;
  total_cents: number | null;
  financial_access?: boolean;
  currency: string;
  expires_at: string | null;
  payment: { pix_copy_paste?: string; pix_qrcode_image?: string; expires_at?: string; provider_status?: string } | null;
  items: EventOrderItem[];
  caravan: { id: string; name: string; mode?: 'CENTRAL' | 'INDIVIDUAL' } | null;
  caravan_mode?: 'CENTRAL' | 'INDIVIDUAL';
}
export type CommerceRequest = <T>(path: string, body?: unknown) => Promise<T>;
export class CommerceError extends Error {
  status: number;
  code: string;
  constructor(message: string, status: number, code = '') { super(message); this.status = status; this.code = code; }
}
export const money = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export function actionTextColor(hex: string): string {
  if (!/^#[a-f\d]{6}$/i.test(hex)) return '#ffffff';
  const rgb = [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16) / 255).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722 > 0.179 ? '#000000' : '#ffffff';
}
export const statusLabel = (status: string) => ({
  CONFIRMED: 'Inscrição confirmada', PAID: 'Confirmado', FREE: 'Confirmado', USED: 'Entrada registrada',
  PENDING: 'Aguardando pagamento', PAYMENT_PENDING: 'Aguardando pagamento', RESERVED: 'Vagas reservadas',
  PAYMENT_CREATING: 'Preparando pagamento', PAYMENT_PROCESSING: 'Conferindo pagamento',
  PAYMENT_SETUP: 'Preparando pagamento', AWAITING_PAYMENT: 'Aguardando pagamento', PAYMENT_RECONCILING: 'Conferindo pagamento',
  EXPIRED: 'Reserva encerrada', CANCELED: 'Cancelado', CANCELLED: 'Cancelado', REFUNDED: 'Estornado',
  PAYMENT_EXCEPTION: 'Pagamento em análise', RECONCILIATION_REQUIRED: 'Pagamento em análise',
  CANCELLATION_REQUESTED: 'Cancelamento solicitado', CANCEL_REQUESTED: 'Cancelamento solicitado', REFUND_PROCESSING: 'Estorno em processamento', PAID_NEEDS_REVIEW: 'Pagamento em análise', TRANSFERRED: 'Transferido',
  CHECKED_IN: 'Entrada registrada', REVIEW: 'Em análise',
}[status] || 'Situação em atualização');
export function participantTotal(offer: EventOffer, quantity: number, caravan: boolean, rules?: EventOffers['caravan_rules']) {
  const base = offer.price_cents * quantity;
  const bps = caravan ? (rules?.discount_bps ?? Math.round((rules?.discount_percent || 0) * 100)) : 0;
  return Math.round(base * (10000 - Math.max(0, Math.min(10000, bps))) / 10000);
}
