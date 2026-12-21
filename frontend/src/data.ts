export type PaymentMethod = 'pix' | 'din' | 'deb' | 'cre' | 'fiado' | 'assinatura';
export type AppointmentStatus =
  | 'agendado'
  | 'confirmado'
  | 'atendimento'
  | 'concluido'
  | 'faltou'
  | 'cancelado';
export type AppointmentLabel = 'normal' | 'encaixe';
export type ClientCategory = 'vip' | 'subscriber' | 'debt' | 'new';
const validClientCategories: ClientCategory[] = ['vip', 'subscriber', 'debt', 'new'];

export interface BarberConfig {
  name: string;
  tagline: string;
  emoji: string;
  logo: string;
  theme: string;
  accent: string;
  font: string;
  radius: number;
  open: string;
  close: string;
  slot: number;
  closed: number[];
  ptsEvery: number;
  ptsGoal: number;
  rewardValue: number;
  waMsg: string;
}

export interface Professional {
  id: string;
  name: string;
  color: string;
  comS: number;
  comP: number;
  active: boolean;
  archived?: boolean;
}

export interface Service {
  id: string;
  name: string;
  cat: string;
  price: number;
  dur: number;
  com: number | null;
  active: boolean;
}

export interface Product {
  id: string;
  name: string;
  price: number;
  cost: number;
  qty: number;
  min: number;
}

export interface Client {
  id: string;
  name: string;
  phone: string;
  birth: string;
  notes: string;
  points: number;
  created: string;
  categories?: ClientCategory[];
  category?: 'normal' | 'vip';
}

export interface Appointment {
  id: string;
  date: string;
  start: number;
  dur: number;
  proId: string;
  clientId: string | null;
  clientName: string;
  phone: string;
  services: string[];
  status: AppointmentStatus;
  notes: string;
  saleId?: string;
  label?: AppointmentLabel;
  clientCategories?: ClientCategory[];
  subscriptionId?: string;
  subscriptionCreditUsed?: boolean;
  subscriptionCreditServiceId?: string;
}

export interface SaleItem {
  t: 's' | 'p' | 'plan';
  id: string;
  name: string;
  qty: number;
  price: number;
  cost: number;
  pct: number;
  c: number;
}

export interface Sale {
  id: string;
  date: string;
  ts: number;
  clientId: string | null;
  clientName: string;
  proId: string;
  items: SaleItem[];
  sub: number;
  discount: number;
  redeem: boolean;
  total: number;
  pay: PaymentMethod;
  apptId: string | null;
  paidTotal?: number;
  subscriptionId?: string;
  subscriptionCreditServiceId?: string;
  earned?: number;
}

export interface SubscriptionPlan {
  id: string;
  name: string;
  cycleMonths: number;
  creditsPerMonth: number;
  serviceIds: string[];
  price: number;
  active: boolean;
}

export interface ClientSubscription {
  id: string;
  clientId: string;
  planId: string;
  paymentSaleId?: string;
  startDate: string;
  paidThrough: string;
  status: 'active' | 'cancelled';
  cancelledAt?: string;
}

export interface DebtPayment {
  id: string;
  date: string;
  amount: number;
  method: Exclude<PaymentMethod, 'fiado' | 'assinatura'>;
}

export interface Debt {
  id: string;
  saleId: string;
  clientId: string;
  proId: string;
  amount: number;
  balance: number;
  createdAt: string;
  payments: DebtPayment[];
}

export interface SharedSaleSummary {
  date: string;
  pay: PaymentMethod;
  total: number;
  received: number;
  cost: number;
  count: number;
}

export interface SharedFinanceSummary {
  date: string;
  total: number;
}

export interface Expense {
  id: string;
  date: string;
  desc: string;
  cat: string;
  val: number;
}

export interface BarberState {
  meta: { demo?: boolean };
  config: BarberConfig;
  pros: Professional[];
  services: Service[];
  products: Product[];
  clients: Client[];
  sales: Sale[];
  expenses: Expense[];
  appts: Appointment[];
  plans: SubscriptionPlan[];
  subscriptions: ClientSubscription[];
  debts: Debt[];
  sharedSalesSummary?: SharedSaleSummary[];
  sharedFinanceSummary?: SharedFinanceSummary[];
}

export const LEGACY_STORAGE_KEY = 'ar_barbearia_v2';
const DAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const initialConfig: BarberConfig = {
  name: 'AR Barbearia',
  tagline: 'Alan Rodrigues',
  emoji: '✂️',
  logo: '',
  theme: 'classica',
  accent: '#c9974a',
  font: 'playfair',
  radius: 6,
  open: '09:00',
  close: '20:00',
  slot: 30,
  closed: [0],
  ptsEvery: 10,
  ptsGoal: 100,
  rewardValue: 30,
  waMsg:
    'Fala, {cliente}! Passando pra confirmar seu horário na {barbearia}: {data} às {hora} ({servicos}). Tá confirmado? ✂️',
};

export function uid(): string {
  return globalThis.crypto?.randomUUID?.() ?? `id-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function dateFromOffset(offset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function minutes(time: string): number {
  const [hours, mins] = time.split(':').map(Number);
  return hours * 60 + mins;
}

export function clock(value: number): string {
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}

export function formatDate(value: string): string {
  if (!value) return '—';
  return new Date(`${value}T12:00:00`).toLocaleDateString('pt-BR');
}

export function money(value: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value || 0);
}

export function newBarberState(): BarberState {
  const state: BarberState = {
    meta: { demo: true },
    config: { ...initialConfig },
    pros: [
      { id: 'p1', name: 'Alan', color: '#d4a24c', comS: 50, comP: 10, active: true },
      { id: 'p2', name: 'Diego', color: '#5fa8d3', comS: 50, comP: 10, active: true },
    ],
    services: [
      { id: 's1', name: 'Corte masculino', cat: 'Cabelo', price: 45, dur: 40, com: null, active: true },
      { id: 's2', name: 'Degradê (fade)', cat: 'Cabelo', price: 55, dur: 45, com: null, active: true },
      { id: 's3', name: 'Barba', cat: 'Barba', price: 35, dur: 30, com: null, active: true },
    ],
    products: [
      { id: 'pr1', name: 'Pomada modeladora', price: 45, cost: 22, qty: 14, min: 5 },
      { id: 'pr2', name: 'Óleo para barba', price: 52, cost: 24, qty: 9, min: 4 },
    ],
    clients: [],
    sales: [],
    expenses: [],
    appts: [],
    plans: [],
    subscriptions: [],
    debts: [],
  };
  const client: Client = {
    id: 'c1',
    name: 'Lucas Almeida',
    phone: '',
    birth: '',
    notes: '',
    points: 0,
    created: today(),
    categories: [],
  };
  state.clients.push(client);
  state.appts.push({
    id: uid(),
    date: today(),
    start: minutes('10:00'),
    dur: 40,
    proId: 'p1',
    clientId: client.id,
    clientName: client.name,
    phone: '',
    services: ['s1'],
    status: 'confirmado',
    notes: '',
  });
  return state;
}

export function normalizeBarberState(input: Partial<BarberState>): BarberState {
  const defaults = newBarberState();
  return {
    ...defaults,
    ...input,
    meta: input.meta ?? {},
    config: { ...defaults.config, ...input.config },
    pros: (input.pros ?? defaults.pros).map((professional) => ({
      ...professional,
      id: typeof professional.id === 'string' && professional.id.trim() ? professional.id : uid(),
    })),
    services: (input.services ?? defaults.services).map((service) => ({
      ...service,
      id: typeof service.id === 'string' && service.id.trim() ? service.id : uid(),
    })),
    products: input.products ?? defaults.products,
    clients: (input.clients ?? []).map((item) => ({
      ...item,
      categories: Array.isArray(item.categories)
        ? item.categories.filter((category) => validClientCategories.includes(category))
        : item.category === 'vip' ? ['vip'] : [],
    })),
    sales: input.sales ?? [],
    expenses: input.expenses ?? [],
    appts: input.appts ?? [],
    plans: input.plans ?? [],
    subscriptions: input.subscriptions ?? [],
    debts: input.debts ?? [],
    sharedSalesSummary: input.sharedSalesSummary,
    sharedFinanceSummary: input.sharedFinanceSummary,
  };
}

export function readLegacyState(): BarberState | null {
  try {
    const raw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BarberState>;
    if (!parsed.config || !Array.isArray(parsed.pros)) return null;
    return normalizeBarberState(parsed);
  } catch {
    return null;
  }
}

export const paymentMethods: { value: PaymentMethod; label: string }[] = [
  { value: 'pix', label: 'Pix' },
  { value: 'din', label: 'Dinheiro' },
  { value: 'deb', label: 'Débito' },
  { value: 'cre', label: 'Crédito' },
  { value: 'fiado', label: 'Fiado' },
  { value: 'assinatura', label: 'Assinatura' },
];

export const appointmentStatuses: { value: AppointmentStatus; label: string }[] = [
  { value: 'agendado', label: 'Agendado' },
  { value: 'confirmado', label: 'Confirmado' },
  { value: 'atendimento', label: 'Em atendimento' },
  { value: 'concluido', label: 'Concluído' },
  { value: 'faltou', label: 'Faltou' },
  { value: 'cancelado', label: 'Cancelado' },
];

export const weekDays = DAYS;

export function makeSale(
  state: BarberState,
  input: {
    date: string;
    proId: string;
    clientId: string | null;
    clientName: string;
    lines: { type: 's' | 'p'; id: string; qty: number }[];
    discount: number;
    redeem: boolean;
    pay: PaymentMethod;
    apptId?: string | null;
    subscriptionId?: string;
    subscriptionCreditServiceId?: string;
  },
): Sale {
  const professional = state.pros.find((person) => person.id === input.proId);
  const items = input.lines.map((line) => {
    const service = line.type === 's' ? state.services.find((item) => item.id === line.id) : undefined;
    const product = line.type === 'p' ? state.products.find((item) => item.id === line.id) : undefined;
    const source = service ?? product;
    const pct = service
      ? service.com ?? professional?.comS ?? 0
      : professional?.comP ?? 0;
    return {
      t: line.type,
      id: line.id,
      name: source?.name ?? 'Item removido',
      qty: line.qty,
      price: source?.price ?? 0,
      cost: product ? product.cost * line.qty : 0,
      pct,
      c: 0,
    } satisfies SaleItem;
  });
  const sub = items.reduce((sum, item) => sum + item.price * item.qty, 0);
  const creditCoveredAmount = items.reduce((sum, item) =>
    item.t === 's' && item.id === input.subscriptionCreditServiceId
      ? sum + item.price * Math.min(item.qty, 1)
      : sum, 0);
  const billableSubtotal = Math.max(0, sub - creditCoveredAmount);
  const discount = Math.min(billableSubtotal, Math.max(0, input.discount) + (input.redeem ? state.config.rewardValue : 0));
  const total = billableSubtotal - discount;
  const ratio = billableSubtotal ? total / billableSubtotal : 0;
  items.forEach((item) => {
    const covered = item.t === 's' && item.id === input.subscriptionCreditServiceId
      ? item.price * Math.min(item.qty, 1)
      : 0;
    const commissionable = covered + (item.price * item.qty - covered) * ratio;
    item.c = Number(((commissionable * item.pct) / 100).toFixed(2));
  });
  return {
    id: uid(),
    date: input.date,
    ts: Date.now(),
    clientId: input.clientId,
    clientName: input.clientName,
    proId: input.proId,
    items,
    sub,
    discount,
    redeem: input.redeem,
    total,
    pay: input.pay,
    apptId: input.apptId ?? null,
    paidTotal: input.pay === 'fiado' ? 0 : total,
    ...(input.subscriptionId ? { subscriptionId: input.subscriptionId } : {}),
    ...(input.subscriptionCreditServiceId ? { subscriptionCreditServiceId: input.subscriptionCreditServiceId } : {}),
  };
}

export function addMonths(value: string, months: number): string {
  const date = new Date(`${value}T12:00:00`);
  const day = date.getDate();
  date.setDate(1);
  date.setMonth(date.getMonth() + months);
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  date.setDate(Math.min(day, lastDay));
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function subscriptionEndDate(startDate: string, cycleMonths: number): string {
  const end = new Date(`${addMonths(startDate, cycleMonths)}T12:00:00`);
  end.setDate(end.getDate() - 1);
  return `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-${String(end.getDate()).padStart(2, '0')}`;
}

export function monthlyCreditAllowance(plan: SubscriptionPlan, subscription: ClientSubscription, date: string): number {
  if (subscription.status !== 'active' || date < subscription.startDate || date > subscription.paidThrough) return 0;
  if (subscription.startDate.slice(0, 7) !== date.slice(0, 7)) return plan.creditsPerMonth;
  const [year, month, day] = subscription.startDate.split('-').map(Number);
  const daysInMonth = new Date(year, month, 0).getDate();
  return Math.floor(plan.creditsPerMonth * (daysInMonth - day + 1) / daysInMonth);
}

export function availableSubscriptionCredit(
  state: BarberState,
  clientId: string | null,
  date: string,
): { subscription: ClientSubscription; plan: SubscriptionPlan; remaining: number } | null {
  if (!clientId) return null;
  const subscription = state.subscriptions
    .filter((item) => item.clientId === clientId && item.status === 'active' && item.startDate <= date && item.paidThrough >= date)
    .sort((a, b) => b.startDate.localeCompare(a.startDate))[0];
  if (!subscription) return null;
  const plan = state.plans.find((item) => item.id === subscription.planId);
  if (!plan) return null;
  const allowance = monthlyCreditAllowance(plan, subscription, date);
  const used = state.appts.filter((item) =>
    item.subscriptionId === subscription.id &&
    item.subscriptionCreditUsed &&
    item.status === 'concluido' &&
    item.date.slice(0, 7) === date.slice(0, 7),
  ).length;
  return { subscription, plan, remaining: Math.max(0, allowance - used) };
}

export function appointmentEnd(appt: Appointment): string {
  return clock(appt.start + appt.dur);
}

export function dayIsClosed(config: BarberConfig, date: string): boolean {
  return config.closed.includes(new Date(`${date}T12:00:00`).getDay());
}
