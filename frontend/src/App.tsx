import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  AutoComplete,
  Avatar,
  Button,
  Card,
  Checkbox,
  Col,
  ConfigProvider,
  DatePicker,
  Descriptions,
  Divider,
  Dropdown,
  Form,
  Input,
  InputNumber,
  Layout,
  Menu,
  Modal,
  Progress,
  Row,
  Select,
  Space,
  Statistic,
  Switch,
  Table,
  Tag,
  Typography,
  Upload,
  message,
  theme,
} from 'antd';
import type { MenuProps, TableProps } from 'antd';
import ptBR from 'antd/locale/pt_BR';
import {
  AppstoreOutlined,
  BarChartOutlined,
  CalendarOutlined,
  DollarOutlined,
  DownloadOutlined,
  EllipsisOutlined,
  FileTextOutlined,
  LockOutlined,
  LogoutOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  PlusOutlined,
  ScissorOutlined,
  SettingOutlined,
  ShoppingOutlined,
  StarFilled,
  TeamOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import dayjs from 'dayjs';
import AccessControlPage from './AccessControlPage';
import {
  canEditModule,
  canViewModule,
  defaultStaffPermissions,
  normalizeStaffPermissions,
  type StaffModuleKey,
  type StaffPermissions,
} from './permissions';
import {
  availableSubscriptionCredit,
  appointmentStatuses,
  clock,
  dayIsClosed,
  dateFromOffset,
  formatDate,
  makeSale,
  minutes,
  money,
  normalizeBarberState,
  newBarberState,
  paymentMethods,
  readLegacyState,
  today,
  uid,
  weekDays,
  type Appointment,
  type AppointmentLabel,
  type AppointmentStatus,
  type BarberState,
  type Client,
  type ClientCategory,
  type ClientSubscription,
  type Debt,
  type Expense,
  type PaymentMethod,
  type Product,
  type Professional,
  type Sale,
  type SubscriptionPlan,
  type Service,
  subscriptionEndDate,
} from './data';
import barbershopPhoto from './assets/barbershop-background.jpg';

const { Header, Sider, Content } = Layout;
const { Title, Text } = Typography;
interface PwaInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface PwaInstallActionProps {
  installed: boolean;
  prompt: PwaInstallPromptEvent | null;
  onPromptConsumed: (installed: boolean) => void;
  floating?: boolean;
}

function isInstalledPwa() {
  const navigatorWithStandalone = navigator as Navigator & { standalone?: boolean };
  return window.matchMedia('(display-mode: standalone)').matches || navigatorWithStandalone.standalone === true;
}

const visualThemes: Record<string, { background: string; panel: string; accent: string; light?: boolean }> = {
  tijolo: { background: '#15100e', panel: '#1e1714', accent: '#dca54c' },
  classica: { background: '#1a1410', panel: '#231b15', accent: '#c9974a' },
  noir: { background: '#101012', panel: '#19191b', accent: '#b9c0cc' },
  navalha: { background: '#130b0b', panel: '#1d1111', accent: '#d8453b' },
  floresta: { background: '#0f1611', panel: '#16211a', accent: '#a9c46c' },
  marinho: { background: '#0b1220', panel: '#111b2e', accent: '#e0b25a' },
  papel: { background: '#e9dfca', panel: '#f6eedb', accent: '#8c5a1f', light: true },
};
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim() ?? '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';
function isPublicSupabaseKey(value: string) {
  if (/^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(value)) return true;
  const parts = value.split('.');
  if (parts.length !== 3 || !parts[1] || !parts[2]) return false;
  try {
    const payload = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const decoded = atob(payload.padEnd(Math.ceil(payload.length / 4) * 4, '='));
    return JSON.parse(decoded).role === 'anon';
  } catch {
    return false;
  }
}
const projectUrlIsValid = (() => {
  try {
    const parsed = new URL(supabaseUrl);
    return parsed.protocol === 'https:' &&
      parsed.hostname.endsWith('.supabase.co') &&
      !parsed.hostname.includes('sample-project') &&
      !parsed.hostname.includes('YOUR_PROJECT_ID');
  } catch {
    return false;
  }
})();
const configured = projectUrlIsValid && isPublicSupabaseKey(supabaseAnonKey);
const supabaseClient: SupabaseClient | null = configured ? createClient(supabaseUrl, supabaseAnonKey) : null;

type PageKey = 'agenda' | 'caixa' | 'clientes' | 'servicos' | 'equipe' | 'assinaturas' | 'estoque' | 'fin' | 'self' | 'acessos' | 'ajustes';
type ClientCategoryFilter = 'all' | 'normal' | 'vip' | 'subscriber' | 'debt' | 'new';
type FieldKind = 'text' | 'textarea' | 'number' | 'select' | 'date' | 'time' | 'checkbox' | 'color' | 'multi' | 'choices' | 'client' | 'hidden';
interface FieldOption {
  label: string;
  value: string | number;
}
interface EditorField {
  name: string;
  label: string;
  type?: FieldKind;
  disabled?: boolean;
  required?: boolean;
  min?: number;
  max?: number;
  options?: FieldOption[];
  clients?: Client[];
  help?: string;
}
interface EditorState {
  title: string;
  fields: EditorField[];
  values: Record<string, unknown>;
  onSave: (values: Record<string, unknown>) => void | false;
}
interface CheckoutState {
  appointment?: Appointment;
}
interface AppointmentDraft {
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
  label?: AppointmentLabel;
  clientCategories?: ClientCategory[];
  notes: string;
}
interface ProfessionalFinanceRow {
  id: string;
  name: string;
  sales: number;
  revenue: number;
  serviceCommission: number;
  productCommission: number;
}
const navigation: { key: PageKey; label: string; icon: React.ReactNode }[] = [
  { key: 'agenda', label: 'Agenda', icon: <CalendarOutlined /> },
  { key: 'caixa', label: 'Caixa', icon: <DollarOutlined /> },
  { key: 'clientes', label: 'Clientes', icon: <UserOutlined /> },
  { key: 'servicos', label: 'Serviços', icon: <ScissorOutlined /> },
  { key: 'equipe', label: 'Equipe', icon: <TeamOutlined /> },
  { key: 'assinaturas', label: 'Assinaturas', icon: <StarFilled /> },
  { key: 'estoque', label: 'Estoque', icon: <ShoppingOutlined /> },
  { key: 'fin', label: 'Financeiro', icon: <BarChartOutlined /> },
  { key: 'self', label: 'Autoagenda', icon: <AppstoreOutlined /> },
  { key: 'acessos', label: 'Acessos', icon: <LockOutlined /> },
  { key: 'ajustes', label: 'Ajustes', icon: <SettingOutlined /> },
];
const pageModules: Partial<Record<PageKey, StaffModuleKey>> = {
  agenda: 'agenda',
  caixa: 'cash',
  clientes: 'clients',
  servicos: 'services',
  equipe: 'team',
  assinaturas: 'subscriptions',
  estoque: 'inventory',
  fin: 'finance',
  self: 'self',
};
const paymentLabel = (key: string) => paymentMethods.find((item) => item.value === key)?.label ?? key;
const clientCategoryOptions: { value: ClientCategory; label: string; color: string }[] = [
  { value: 'vip', label: 'VIP', color: 'gold' },
  { value: 'subscriber', label: 'Assinante', color: 'purple' },
  { value: 'debt', label: 'Fiado', color: 'red' },
  { value: 'new', label: 'Novo', color: 'blue' },
];
const clientCategoriesFor = (client?: Client): ClientCategory[] =>
  client?.categories ?? (client?.category === 'vip' ? ['vip'] : []);
const clientFields: EditorField[] = [
  { name: 'name', label: 'Nome', required: true },
  { name: 'phone', label: 'WhatsApp' },
  { name: 'birth', label: 'Aniversário', type: 'date' },
  { name: 'categories', label: 'Classificações', type: 'multi', options: clientCategoryOptions.map(({ value, label }) => ({ value, label })) },
  { name: 'points', label: 'Pontos de fidelidade', type: 'number', min: 0 },
  { name: 'notes', label: 'Preferências e observações', type: 'textarea' },
];
const serviceFields: EditorField[] = [
  { name: 'name', label: 'Nome do serviço', required: true },
  { name: 'cat', label: 'Categoria' },
  { name: 'price', label: 'Preço (R$)', type: 'number', min: 0, required: true },
  { name: 'dur', label: 'Duração (min)', type: 'number', min: 5, required: true },
  { name: 'com', label: 'Comissão (%) · opcional', type: 'number', min: 0, max: 100 },
  { name: 'active', label: 'Ativo', type: 'checkbox' },
];
const professionalFields: EditorField[] = [
  { name: 'name', label: 'Nome', required: true },
  { name: 'color', label: 'Cor da agenda', type: 'color' },
  { name: 'comS', label: 'Comissão de serviços (%)', type: 'number', min: 0, max: 100 },
  { name: 'comP', label: 'Comissão de produtos (%)', type: 'number', min: 0, max: 100 },
  { name: 'active', label: 'Ativo na agenda', type: 'checkbox' },
];
const productFields: EditorField[] = [
  { name: 'name', label: 'Produto', required: true },
  { name: 'cost', label: 'Custo (R$)', type: 'number', min: 0 },
  { name: 'price', label: 'Preço de venda (R$)', type: 'number', min: 0, required: true },
  { name: 'qty', label: 'Estoque atual', type: 'number', min: 0 },
  { name: 'min', label: 'Estoque mínimo', type: 'number', min: 0 },
];
const expenseFields: EditorField[] = [
  { name: 'date', label: 'Data', type: 'date', required: true },
  { name: 'desc', label: 'Descrição', required: true },
  { name: 'cat', label: 'Categoria', options: ['Fixa', 'Material', 'Marketing', 'Impostos', 'Outros'].map((value) => ({ label: value, value })) },
  { name: 'val', label: 'Valor (R$)', type: 'number', min: 0, required: true },
];

function App() {
  const [msg, contextHolder] = message.useMessage();
  const [modal, modalContextHolder] = Modal.useModal();
  const client = supabaseClient;
  const [pwaInstallPrompt, setPwaInstallPrompt] = useState<PwaInstallPromptEvent | null>(null);
  const [pwaInstalled, setPwaInstalled] = useState(isInstalledPwa);
  const [state, setState] = useState<BarberState>(() => newBarberState());
  const stateRef = useRef(state);
  const [legacyState, setLegacyState] = useState<BarberState | null>(() => {
    try {
      const saved = localStorage.getItem('ar_barbearia_legacy_migration');
      if (saved) return JSON.parse(saved) as BarberState;
      const legacy = readLegacyState();
      if (legacy) localStorage.setItem('ar_barbearia_legacy_migration', JSON.stringify(legacy));
      return legacy;
    } catch {
      return readLegacyState();
    }
  });
  const [session, setSession] = useState<Session | null>(null);
  const [activeRole, setActiveRole] = useState('');
  const [staffPermissions, setStaffPermissions] = useState<StaffPermissions>(() => normalizeStaffPermissions(defaultStaffPermissions));
  const [authReady, setAuthReady] = useState(false);
  const [passwordFlow, setPasswordFlow] = useState(() => {
    const query = new URLSearchParams(window.location.search);
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    return query.get('auth') === 'password' || ['invite', 'recovery'].includes(hash.get('type') ?? '');
  });
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [workspaceError, setWorkspaceError] = useState('');
  const [shopId, setShopId] = useState('');
  const shopIdRef = useRef('');
  const revisionRef = useRef(0);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saving = useRef(false);
  const saveTask = useRef<Promise<void> | null>(null);
  const savePending = useRef(false);
  const saveBlocked = useRef(false);
  const checkoutLoading = useRef(false);
  const flushCloudStateRef = useRef<() => Promise<void>>(async () => undefined);
  const loadedUser = useRef('');
  const [syncStatus, setSyncStatus] = useState('');
  const [syncError, setSyncError] = useState('');
  const [page, setPage] = useState<PageKey>('agenda');
  const [selectedDate, setSelectedDate] = useState(today());
  const [financeStartDate, setFinanceStartDate] = useState(() => dateFromOffset(-29));
  const [financeEndDate, setFinanceEndDate] = useState(today);
  const [search, setSearch] = useState('');
  const [clientCategoryFilter, setClientCategoryFilter] = useState<ClientCategoryFilter>('all');
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [checkout, setCheckout] = useState<CheckoutState | null>(null);
  const [bookingOpen, setBookingOpen] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);

  useEffect(() => {
    const handleInstallPrompt = (event: Event) => {
      event.preventDefault();
      setPwaInstallPrompt(event as PwaInstallPromptEvent);
    };
    const handleInstalled = () => {
      setPwaInstallPrompt(null);
      setPwaInstalled(true);
    };

    window.addEventListener('beforeinstallprompt', handleInstallPrompt);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleInstallPrompt);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const updateViewport = () => {
      document.documentElement.style.setProperty('--modal-viewport-height', `${viewport.height}px`);
      document.documentElement.style.setProperty('--modal-viewport-top', `${viewport.offsetTop}px`);
    };
    updateViewport();
    viewport.addEventListener('resize', updateViewport);
    viewport.addEventListener('scroll', updateViewport);
    return () => {
      viewport.removeEventListener('resize', updateViewport);
      viewport.removeEventListener('scroll', updateViewport);
      document.documentElement.style.removeProperty('--modal-viewport-height');
      document.documentElement.style.removeProperty('--modal-viewport-top');
    };
  }, []);

  const updateState = useCallback((updater: (current: BarberState) => BarberState) => {
    const next = updater(stateRef.current);
    stateRef.current = next;
    setState(next);
    try {
      localStorage.setItem('ar_barbearia_v2', JSON.stringify(next));
    } catch {
      msg.error('Não foi possível salvar o cache local. Verifique o tamanho do logo.');
    }
    if (!client || !shopIdRef.current || saveBlocked.current) return;
    savePending.current = true;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void flushCloudStateRef.current(), 500);
  }, [client, msg]);

  const flushCloudState = useCallback(async () => {
    if (saving.current) {
      await saveTask.current;
      return;
    }
    if (!client || !shopIdRef.current || !savePending.current || saveBlocked.current) return;
    saving.current = true;
    savePending.current = false;
    const shop = shopIdRef.current;
    const revision = revisionRef.current;
    const snapshot = JSON.parse(JSON.stringify(stateRef.current)) as BarberState;
    setSyncStatus('Salvando alterações…');
    const task = (async () => {
      try {
        const { data, error } = await client.rpc('save_barbershop_state', {
          p_shop_id: shop,
          p_state: snapshot,
          p_expected_revision: revision,
        });
        if (error) throw error;
        revisionRef.current = Number(data);
        setSyncError('');
        setSyncStatus(`Sincronizado · ${session?.user.email ?? ''}`);
        if (activeRole === 'staff') {
          const { data: aggregateRows, error: aggregateError } = await client.rpc('get_barbershop_state', {
            p_shop_id: shop,
          });
          if (aggregateError) {
            msg.warning(`Os dados foram salvos, mas os totais compartilhados não puderam ser atualizados: ${aggregateError.message}`);
          } else {
            const aggregateRow = Array.isArray(aggregateRows) ? aggregateRows[0] : aggregateRows;
            if (aggregateRow?.state?.sharedSalesSummary) {
              const next = {
                ...stateRef.current,
                sharedSalesSummary: aggregateRow.state.sharedSalesSummary,
                sharedFinanceSummary: aggregateRow.state.sharedFinanceSummary,
              };
              stateRef.current = next;
              setState(next);
            }
          }
        }
      } catch (error) {
        const detail = error instanceof Error
          ? error.message
          : error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
            ? error.message
            : String(error);
        saveBlocked.current = true;
        setSyncError(detail);
        setSyncStatus(detail.includes('state_conflict') ? 'Conflito de sincronização' : 'Falha ao sincronizar');
        msg.error(
          detail.includes('state_conflict')
            ? 'Outro aparelho alterou estes dados. Baixe um backup antes de atualizar.'
            : `Falha ao sincronizar: ${detail}`,
        );
      } finally {
        saving.current = false;
        saveTask.current = null;
        if (savePending.current && !saveBlocked.current) void flushCloudState();
      }
    })();
    saveTask.current = task;
    await task;
  }, [activeRole, client, msg, session?.user.email]);
  flushCloudStateRef.current = flushCloudState;

  const openWorkspace = useCallback(async (activeSession: Session) => {
    if (!client || loadedUser.current === activeSession.user.id) return;
    loadedUser.current = activeSession.user.id;
    setWorkspaceError('');
    setSyncStatus('Carregando dados da barbearia…');
    const { data: memberships, error: membershipError } = await client
      .from('barbershop_members')
      .select('shop_id,role,professional_id,permissions')
      .eq('user_id', activeSession.user.id);
    if (membershipError) {
      loadedUser.current = '';
      setWorkspaceError(membershipError.message);
      return;
    }
    let membership = memberships?.[0] as { shop_id: string; role: string; professional_id: string | null; permissions?: unknown } | undefined;
    if (!membership && activeSession.user.user_metadata?.barbershow_owner_signup) {
      const initialState = newBarberState();
      const shopName = String(activeSession.user.user_metadata.barbershop_name || initialState.config.name);
      initialState.config.name = shopName;
      const { data: createdId, error } = await client.rpc('create_barbershop', {
        p_name: shopName,
        p_initial_state: initialState,
      });
      if (error) {
        loadedUser.current = '';
        setWorkspaceError(error.message);
        return;
      }
      membership = { shop_id: String(createdId), role: 'owner', professional_id: null };
    }
    if (!membership) {
      loadedUser.current = '';
      setWorkspaceError(
        'Esta conta ainda não está vinculada a uma barbearia. Peça ao proprietário para liberar seu e-mail e entre novamente.',
      );
      return;
    }
    const { data: rows, error: stateError } = await client.rpc('get_barbershop_state', {
      p_shop_id: membership.shop_id,
    });
    const row = Array.isArray(rows) ? rows[0] : rows;
    if (stateError || !row?.state?.config || !row?.state?.pros) {
      loadedUser.current = '';
      const errorText = stateError?.message ?? 'Os dados compartilhados da barbearia estão inválidos.';
      setWorkspaceError(errorText.includes('staff_professional_required')
        ? 'Sua conta ainda não está vinculada a um profissional. Peça à gerente para fazer essa associação.'
        : errorText.includes('staff_professional_not_found')
          ? 'O profissional associado à sua conta não está mais disponível. Peça à gerente para revisar o vínculo.'
          : errorText);
      return;
    }
    const needsProfessionalIds = membership.role === 'owner'
      && Array.isArray(row.state.pros)
      && row.state.pros.some((professional: unknown) =>
        !professional
        || typeof professional !== 'object'
        || !('id' in professional)
        || typeof professional.id !== 'string'
        || !professional.id.trim(),
      );
    const needsServiceIds = Array.isArray(row.state.services)
      && row.state.services.some((service: unknown) =>
        !service
        || typeof service !== 'object'
        || !('id' in service)
        || typeof service.id !== 'string'
        || !service.id.trim(),
      );
    if (needsServiceIds && membership.role !== 'owner') {
      loadedUser.current = '';
      setWorkspaceError('Alguns serviços precisam ser corrigidos. Peça à gerente para entrar no sistema e aguardar a sincronização.');
      return;
    }
    const loaded = normalizeBarberState(row.state as Partial<BarberState>);
    stateRef.current = loaded;
    setState(loaded);
    try {
      localStorage.setItem('ar_barbearia_v2', JSON.stringify(loaded));
    } catch {
      // The cloud copy remains the source of truth when local storage is full.
    }
    shopIdRef.current = membership.shop_id;
    revisionRef.current = Number(row.revision);
    saveBlocked.current = false;
    setActiveRole(membership.role);
    setStaffPermissions(normalizeStaffPermissions(membership.permissions));
    setShopId(membership.shop_id);
    setSyncStatus(`Sincronizado · ${activeSession.user.email ?? ''}`);
    if (needsProfessionalIds || needsServiceIds) updateState((current) => current);
  }, [client, updateState]);

  useEffect(() => {
    if (!client) {
      setAuthReady(true);
      return;
    }
    const { data } = client.auth.onAuthStateChange((event, activeSession) => {
      if (event === 'PASSWORD_RECOVERY' || new URLSearchParams(window.location.search).get('auth') === 'password') {
        setPasswordFlow(true);
      }
      if (activeSession && loadedUser.current && loadedUser.current !== activeSession.user.id) {
        if (saveTimer.current) clearTimeout(saveTimer.current);
        shopIdRef.current = '';
        loadedUser.current = '';
        savePending.current = false;
        saveBlocked.current = false;
        setSyncError('');
        setShopId('');
        setActiveRole('');
        setStaffPermissions(normalizeStaffPermissions(defaultStaffPermissions));
        const emptyState = newBarberState();
        stateRef.current = emptyState;
        setState(emptyState);
      }
      setSession(activeSession);
      if (!activeSession) {
        if (saveTimer.current) clearTimeout(saveTimer.current);
        shopIdRef.current = '';
        loadedUser.current = '';
        savePending.current = false;
        saveBlocked.current = false;
        setActiveRole('');
        setStaffPermissions(normalizeStaffPermissions(defaultStaffPermissions));
        setShopId('');
        setWorkspaceError('');
        setSyncStatus('');
        setSyncError('');
      } else {
        window.setTimeout(() => void openWorkspace(activeSession), 0);
      }
    });
    void client.auth.getSession().then(({ data: sessionData, error }) => {
      if (error) setWorkspaceError(error.message);
      setSession(sessionData.session);
      if (sessionData.session) void openWorkspace(sessionData.session);
      setAuthReady(true);
    });
    return () => {
      data.subscription.unsubscribe();
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [client, openWorkspace]);

  const authenticated = !!session && !!shopId;
  const pros = state.pros;
  const activePros = pros.filter((person) => person.active && !person.archived);
  const canViewPage = (key: PageKey) => {
    if (key === 'acessos' || key === 'ajustes') return activeRole === 'owner';
    const module = pageModules[key];
    return !!module && canViewModule(activeRole, staffPermissions, module);
  };
  const canEdit = (key: StaffModuleKey) => canEditModule(activeRole, staffPermissions, key);
  const visibleNavigation = navigation.filter(({ key }) => canViewPage(key));
  useEffect(() => {
    if (!canViewPage(page)) setPage(visibleNavigation[0]?.key ?? 'agenda');
  }, [activeRole, page, staffPermissions]);

  const edit = (
    title: string,
    fields: EditorField[],
    values: object,
    onSave: (formValues: Record<string, unknown>) => void | false,
  ) => setEditor({ title, fields, values: values as Record<string, unknown>, onSave });

  const saveClient = (current?: Client) =>
    edit(current ? 'Editar cliente' : 'Novo cliente', clientFields, current ?? {
      id: uid(), name: '', phone: '', birth: '', notes: '', points: 0, created: today(), categories: [],
    }, (values) => {
      const saved = {
        ...values,
        categories: Array.isArray(values.categories) ? values.categories as ClientCategory[] : [],
        name: String(values.name).trim(),
      } as unknown as Client;
      updateState((db) => ({
        ...db,
        clients: current ? db.clients.map((item) => item.id === current.id ? saved : item) : [...db.clients, saved],
        appts: current
          ? db.appts.map((appointment) => appointment.clientId === current.id
              ? { ...appointment, clientCategories: saved.categories ?? [] }
              : appointment)
          : db.appts,
      }));
      msg.success('Cliente salvo.');
    });

  const saveService = (current?: Service) =>
    edit(current ? 'Editar serviço' : 'Novo serviço', serviceFields, current ?? {
      id: uid(), name: '', cat: 'Cabelo', price: 0, dur: 30, com: null, active: true,
    }, (values) => {
      const saved = { ...values, name: String(values.name).trim() } as unknown as Service;
      updateState((db) => ({
        ...db,
        services: current ? db.services.map((item) => item.id === current.id ? saved : item) : [...db.services, saved],
      }));
    });

  const saveProfessional = (current?: Professional) =>
    edit(current ? 'Editar profissional' : 'Adicionar profissional', professionalFields, current ?? {
      id: uid(), name: '', color: '#c9974a', comS: 50, comP: 10, active: true,
    }, (values) => {
      const saved = {
        ...current,
        ...values,
        id: current?.id ?? uid(),
        name: String(values.name).trim(),
      } as Professional;
      updateState((db) => ({
        ...db,
        pros: current ? db.pros.map((item) => item.id === current.id ? saved : item) : [...db.pros, saved],
      }));
    });

  const saveProduct = (current?: Product) =>
    edit(current ? 'Editar produto' : 'Adicionar produto', productFields, current ?? {
      id: uid(), name: '', price: 0, cost: 0, qty: 0, min: 0,
    }, (values) => {
      const saved = { ...values, name: String(values.name).trim() } as unknown as Product;
      updateState((db) => ({
        ...db,
        products: current ? db.products.map((item) => item.id === current.id ? saved : item) : [...db.products, saved],
      }));
    });

  const saveExpense = (current?: Expense) =>
    edit(current ? 'Editar despesa' : 'Nova despesa', expenseFields, current ?? {
      id: uid(), date: today(), desc: '', cat: 'Fixa', val: 0,
    }, (values) => {
      const saved = { ...values, desc: String(values.desc).trim() } as unknown as Expense;
      updateState((db) => ({
        ...db,
        expenses: current ? db.expenses.map((item) => item.id === current.id ? saved : item) : [...db.expenses, saved],
      }));
    });

  const savePlan = (current?: SubscriptionPlan) =>
    edit(current ? 'Editar plano' : 'Novo plano de assinatura', [
      { name: 'name', label: 'Nome do plano', required: true },
      { name: 'cycleMonths', label: 'Ciclo de cobrança (meses)', type: 'number', min: 1, max: 12, required: true },
      { name: 'price', label: 'Preço do ciclo (R$)', type: 'number', min: 0, required: true },
      { name: 'creditsPerMonth', label: 'Créditos por mês', type: 'number', min: 1, required: true },
      { name: 'serviceIds', label: 'Serviços cobertos', type: 'multi', required: true, options: state.services.filter((item) => item.active).map((item) => ({ value: item.id, label: item.name })) },
      { name: 'active', label: 'Ativo', type: 'checkbox' },
    ], current ?? {
      id: uid(), name: '', cycleMonths: 1, price: 0, creditsPerMonth: 1, serviceIds: [], active: true,
    }, (values) => {
      const saved = {
        ...values,
        name: String(values.name).trim(),
        cycleMonths: Number(values.cycleMonths),
        creditsPerMonth: Number(values.creditsPerMonth),
        price: Number(values.price),
        serviceIds: values.serviceIds as string[],
      } as SubscriptionPlan;
      updateState((db) => ({
        ...db,
        plans: current ? db.plans.map((item) => item.id === current.id ? saved : item) : [...db.plans, saved],
      }));
      msg.success('Plano salvo.');
    });

  const createSubscription = (input: { clientId: string; planId: string; pay: Exclude<PaymentMethod, 'fiado' | 'assinatura'> }) => {
    if (activeRole !== 'owner') {
      msg.error('Somente a gerente pode registrar pagamentos ou renovações.');
      return;
    }
    const plan = stateRef.current.plans.find((item) => item.id === input.planId);
    const customer = stateRef.current.clients.find((item) => item.id === input.clientId);
    if (!plan || !customer) {
      msg.error('Selecione um cliente e um plano válidos.');
      return;
    }
    const previous = stateRef.current.subscriptions
      .filter((item) => item.clientId === customer.id && item.status === 'active' && item.paidThrough >= today())
      .sort((a, b) => b.paidThrough.localeCompare(a.paidThrough))[0];
    const startDate = previous
      ? (() => {
          const nextDate = new Date(`${previous.paidThrough}T12:00:00`);
          nextDate.setDate(nextDate.getDate() + 1);
          return `${nextDate.getFullYear()}-${String(nextDate.getMonth() + 1).padStart(2, '0')}-${String(nextDate.getDate()).padStart(2, '0')}`;
        })()
      : today();
    const saleId = uid();
    const subscription: ClientSubscription = {
      id: uid(),
      clientId: customer.id,
      planId: plan.id,
      paymentSaleId: saleId,
      startDate,
      paidThrough: subscriptionEndDate(startDate, plan.cycleMonths),
      status: 'active',
    };
    const sale: Sale = {
      id: saleId,
      date: today(),
      ts: Date.now(),
      clientId: customer.id,
      clientName: customer.name,
      proId: activePros[0]?.id ?? stateRef.current.pros[0]?.id ?? '',
      items: [{
        t: 'plan',
        id: plan.id,
        name: plan.name,
        qty: 1,
        price: plan.price,
        cost: 0,
        pct: 0,
        c: 0,
      }],
      sub: plan.price,
      discount: 0,
      redeem: false,
      total: plan.price,
      pay: input.pay,
      paidTotal: plan.price,
      apptId: null,
    };
    updateState((db) => ({ ...db, sales: [...db.sales, sale], subscriptions: [...db.subscriptions, subscription] }));
    msg.success(`Assinatura registrada para ${customer.name}; validade até ${formatDate(subscription.paidThrough)}.`);
  };

  const openAppointment = (current?: Appointment, defaults: Partial<AppointmentDraft> = {}) => {
    const draft: AppointmentDraft = current
      ? { ...current }
      : {
          id: uid(),
          date: selectedDate,
          start: minutes(state.config.open),
          dur: 30,
          proId: activePros[0]?.id ?? '',
          clientId: null,
          clientName: '',
          phone: '',
          services: [],
          status: 'agendado',
          label: 'normal',
          notes: '',
          ...defaults,
        };
    const initialClient = stateRef.current.clients.find((item) => item.id === draft.clientId)
      ?? stateRef.current.clients.find((item) => item.name.toLowerCase() === draft.clientName.toLowerCase());
    const initialCategories = draft.clientCategories ?? clientCategoriesFor(initialClient);
    const appointmentFields: EditorField[] = [
      { name: 'clientId', label: 'Cliente selecionado', type: 'hidden' },
      {
        name: 'clientName', label: 'Cliente', type: 'client', required: true, clients: state.clients,
        help: canEdit('clients') ? 'Selecione um cliente ou digite um nome para cadastrá-lo.' : 'Para cadastrar clientes, peça à gerente permissão de edição de Clientes.',
      },
      { name: 'phone', label: 'WhatsApp' },
      { name: 'proId', label: 'Profissional', type: 'select', required: true, options: activePros.map((p) => ({ value: p.id, label: p.name })) },
      { name: 'date', label: 'Data', type: 'date', required: true },
      { name: 'time', label: 'Horário', type: 'time', required: true },
      {
        name: 'services', label: 'Serviços', type: 'choices', required: true,
        options: [
          ...state.services.filter((service) => service.active).map((service) => ({ value: service.id, label: `${service.name} · ${money(service.price)}` })),
          ...draft.services.filter((id) => !state.services.some((service) => service.id === id && service.active)).map((id) => {
            const service = state.services.find((item) => item.id === id);
            return { value: id, label: service ? `${service.name} · inativo` : `Serviço removido · ${id}` };
          }),
        ],
      },
      {
        name: 'categories',
        label: 'Classificações do cliente',
        type: 'multi' as const,
        options: clientCategoryOptions.map(({ value, label }) => ({ value, label })),
      },
      {
        name: 'status',
        label: 'Status',
        type: 'select',
        disabled: activeRole !== 'owner' && current?.status === 'concluido',
        options: appointmentStatuses
          .filter((item) => item.value !== 'concluido' || activeRole === 'owner' || current?.status === 'concluido')
          .map((item) => ({ value: item.value, label: item.label })),
      },
      { name: 'label', label: 'Tipo de horário', type: 'select', options: [{ value: 'normal', label: 'Normal' }, { value: 'encaixe', label: 'Encaixe' }] },
      { name: 'notes', label: 'Observação', type: 'textarea' },
    ];
    edit(current ? 'Editar agendamento' : 'Novo agendamento', appointmentFields, {
      ...draft,
      time: clock(draft.start),
      services: draft.services,
      categories: initialCategories,
    }, (values) => {
      if (saveBlocked.current) {
        msg.error('A sincronização está bloqueada. Resolva o erro de sincronização antes de agendar.');
        return false;
      }
      const selectedServices = values.services as string[];
      const selectedCategories = Array.isArray(values.categories)
        ? values.categories as ClientCategory[]
        : initialCategories;
      const categoriesChanged = selectedCategories.length !== initialCategories.length
        || selectedCategories.some((category) => !initialCategories.includes(category));
      const clientName = String(values.clientName).trim();
      const matchingClients = stateRef.current.clients.filter((item) => item.name.toLowerCase() === clientName.toLowerCase());
      const existingClient = stateRef.current.clients.find((item) => item.id === values.clientId && item.name === clientName)
        ?? (matchingClients.length === 1 ? matchingClients[0] : undefined);
      if (!existingClient && matchingClients.length > 1) {
        msg.error('Há clientes com o mesmo nome. Selecione o cliente desejado na lista.');
        return false;
      }
      const serviceDuration = selectedServices.reduce(
        (sum, id) => sum + (stateRef.current.services.find((item) => item.id === id)?.dur ?? 0),
        0,
      );
      const saved: Appointment = {
        ...draft,
        clientName,
        phone: String(values.phone ?? ''),
        clientId: existingClient?.id ?? (!canViewModule(activeRole, staffPermissions, 'clients') && clientName === draft.clientName ? draft.clientId : null),
        proId: String(values.proId),
        date: String(values.date),
        start: minutes(String(values.time)),
        dur: serviceDuration,
        services: selectedServices,
        status: values.status as AppointmentStatus,
        label: values.label as AppointmentLabel,
        clientCategories: selectedCategories,
        notes: String(values.notes ?? ''),
      };
      const persistAppointment = () => {
        const customer = existingClient;
        const newClient: Client | null = customer || !canEdit('clients') ? null : {
          id: uid(), name: saved.clientName, phone: saved.phone, birth: '', notes: '', points: 0, created: today(), categories: selectedCategories,
        };
        saved.clientId = customer?.id ?? newClient?.id ?? saved.clientId;
        updateState((db) => ({
          ...db,
          clients: newClient
            ? [...db.clients, newClient]
            : categoriesChanged && customer && canEdit('clients')
              ? db.clients.map((item) => item.id === customer.id ? { ...item, categories: selectedCategories } : item)
              : db.clients,
          appts: current
            ? db.appts.map((item) => item.id === current.id
                ? saved
                : categoriesChanged && saved.clientId && item.clientId === saved.clientId
                  ? { ...item, clientCategories: selectedCategories }
                  : item)
            : [...db.appts, saved],
        }));
        setSelectedDate(saved.date);
        msg.info('Agendamento registrado. Aguarde a sincronização.');
      };
      const hasConflict = !['cancelado', 'faltou'].includes(saved.status) && stateRef.current.appts.some((other) =>
        other.id !== saved.id &&
        other.proId === saved.proId &&
        other.date === saved.date &&
        !['cancelado', 'faltou'].includes(other.status) &&
        saved.start < other.start + other.dur &&
        other.start < saved.start + saved.dur,
      );
      if (hasConflict) {
        modal.confirm({
          title: 'Horário em conflito',
          content: 'Já existe um agendamento para este profissional neste intervalo. Deseja encaixar mesmo assim?',
          okText: 'Encaixar',
          cancelText: 'Voltar',
          onOk: () => {
            if (!saved.label || saved.label === 'normal') saved.label = 'encaixe';
            persistAppointment();
          },
        });
      } else persistAppointment();
    });
  };

  const removeWithConfirm = (title: string, detail: string, action: () => void) => {
    modal.confirm({
      title,
      content: detail,
      okText: 'Excluir',
      okButtonProps: { danger: true },
      cancelText: 'Cancelar',
      onOk: action,
    });
  };

  const resetBarbershop = async () => {
    if (!client || !session || !shopId) {
      msg.error('Não foi possível identificar a barbearia e a sessão atual.');
      return false;
    }

    const { data, error } = await client.functions.invoke('reset-barbershop', {
      body: { shopId },
    });
    if (error) {
      let detail = error.message;
      let deletedAccounts = 0;
      if ('context' in error && error.context instanceof Response) {
        try {
          const response: unknown = await error.context.json();
          if (response && typeof response === 'object') {
            if ('error' in response && typeof response.error === 'string') detail = response.error;
            if ('deletedAccounts' in response && typeof response.deletedAccounts === 'number') deletedAccounts = response.deletedAccounts;
          }
        } catch {
          // Keep the original Functions error when the response has no JSON body.
        }
      }

      const errorMessage = detail === 'staff_account_deletion_failed'
        ? `${deletedAccounts} conta(s) foram excluídas, mas não foi possível concluir. Os dados ainda não foram zerados; tente novamente.`
        : detail === 'barbershop_reset_failed'
          ? 'As contas da equipe foram excluídas, mas os dados não foram zerados. Tente novamente para concluir o reset.'
          : `Não foi possível concluir o reset: ${detail}`;
      msg.error(errorMessage);
      return false;
    }
    if (data?.success !== true) {
      msg.error('O servidor não confirmou a conclusão do reset.');
      return false;
    }

    loadedUser.current = '';
    await openWorkspace(session);
    msg.success(`Reset concluído. ${Number(data.deletedAccounts ?? 0)} conta(s) de funcionário excluída(s); a gerente e as configurações foram mantidas.`);
    return true;
  };

  const showCheckout = async (appointment?: Appointment) => {
    if (!appointment) {
      setCheckout({});
      return;
    }
    if (checkoutLoading.current) return;
    if (!client || !shopIdRef.current) {
      msg.error('Não foi possível atualizar o agendamento. Verifique a conexão.');
      return;
    }
    checkoutLoading.current = true;
    msg.loading({ key: 'checkout-refresh', content: 'Atualizando agendamento…', duration: 0 });
    try {
      await flushCloudStateRef.current();
      if (saveBlocked.current) {
        msg.error('Resolva o erro de sincronização antes de abrir a comanda.');
        return;
      }
      if (savePending.current || saving.current) {
        msg.error('Aguarde a sincronização das alterações antes de abrir a comanda.');
        return;
      }
      const shop = shopIdRef.current;
      const localState = stateRef.current;
      const revision = revisionRef.current;
      const { data: rows, error } = await client.rpc('get_barbershop_state', { p_shop_id: shop });
      if (error) {
        msg.error(`Não foi possível atualizar o agendamento: ${error.message}`);
        return;
      }
      if (shopIdRef.current !== shop || stateRef.current !== localState || revisionRef.current !== revision || savePending.current || saving.current || saveBlocked.current) {
        msg.warning('Os dados mudaram durante a atualização. Abra a comanda novamente.');
        return;
      }
      const row = Array.isArray(rows) ? rows[0] : rows;
      if (!row?.state?.config || !Array.isArray(row.state.pros) || !Array.isArray(row.state.services) || !Array.isArray(row.state.appts) || row.revision == null || !Number.isSafeInteger(Number(row.revision)) || Number(row.revision) < revision) {
        msg.error('Não foi possível atualizar a comanda: os dados recebidos são inválidos.');
        return;
      }
      if (row.state.services.some((service: unknown) =>
        !service || typeof service !== 'object' || !('id' in service) || typeof service.id !== 'string' || !service.id.trim()
      )) {
        msg.error('Há serviços sem identificação. Entre novamente como gerente e aguarde a sincronização antes de faturar.');
        return;
      }
      const refreshed = normalizeBarberState(row.state as Partial<BarberState>);
      const latestAppointment = refreshed.appts.find((item) => item.id === appointment.id);
      stateRef.current = refreshed;
      revisionRef.current = Number(row.revision);
      setState(refreshed);
      try {
        localStorage.setItem('ar_barbearia_v2', JSON.stringify(refreshed));
      } catch {
        msg.warning('Os dados foram atualizados, mas não foi possível salvar o cache local.');
      }
      if (!latestAppointment || latestAppointment.saleId || ['faltou', 'cancelado'].includes(latestAppointment.status)) {
        msg.warning('Este agendamento não está mais disponível para faturamento.');
        return;
      }
      setCheckout({ appointment: latestAppointment });
    } catch (error) {
      msg.error(`Não foi possível atualizar o agendamento: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      checkoutLoading.current = false;
      msg.destroy('checkout-refresh');
    }
  };

  const moveAppointment = (appointment: Appointment, targetProId: string, targetStart: number) => {
    const currentState = stateRef.current;
    const current = currentState.appts.find((item) => item.id === appointment.id);
    if (!current) {
      msg.error('Este agendamento não foi encontrado.');
      return;
    }
    if (current.saleId || current.subscriptionCreditUsed) {
      msg.warning('Estorne a comanda antes de mover um atendimento já faturado.');
      return;
    }
    if (activeRole !== 'owner' && current.proId !== targetProId) {
      msg.error('Funcionários só podem mover atendimentos dentro da própria coluna.');
      return;
    }
    if (!currentState.pros.some((item) => item.id === targetProId)) {
      msg.error('O profissional selecionado não foi encontrado.');
      return;
    }
    const open = minutes(currentState.config.open);
    const close = minutes(currentState.config.close);
    if (targetStart < open || targetStart + current.dur > close) {
      msg.warning('O atendimento não cabe dentro do horário de funcionamento.');
      return;
    }
    const conflict = currentState.appts.some((other) =>
      other.id !== current.id &&
      other.proId === targetProId &&
      other.date === current.date &&
      !['cancelado', 'faltou'].includes(other.status) &&
      targetStart < other.start + other.dur &&
      other.start < targetStart + current.dur,
    );
    if (conflict) {
      msg.warning('Esse horário já está ocupado para este profissional.');
      return;
    }
    updateState((db) => ({
      ...db,
      appts: db.appts.map((item) => item.id === current.id
        ? { ...item, proId: targetProId, start: targetStart }
        : item),
    }));
    msg.success('Agendamento movido.');
  };

  const finishSale = (sale: Sale) => {
    if (activeRole !== 'owner') {
      msg.error('Somente a gerente pode faturar.');
      return;
    }
    updateState((db) => {
      const next = structuredClone(db);
      if (sale.pay === 'fiado' && sale.clientId && sale.total > 0) {
        next.debts.push({
          id: uid(),
          saleId: sale.id,
          clientId: sale.clientId,
          proId: sale.proId,
          amount: sale.total,
          balance: sale.total,
          createdAt: sale.date,
          payments: [],
        });
      }
      sale.items.filter((item) => item.t === 'p').forEach((item) => {
        const product = next.products.find((entry) => entry.id === item.id);
        if (product) product.qty -= item.qty;
      });
      const customer = sale.clientId ? next.clients.find((item) => item.id === sale.clientId) : undefined;
      if (customer) {
        sale.earned = Math.floor(sale.total / (next.config.ptsEvery || 10));
        customer.points += sale.earned - (sale.redeem ? next.config.ptsGoal : 0);
      }
      next.sales.push(sale);
      if (sale.apptId) {
        const appointment = next.appts.find((item) => item.id === sale.apptId);
        if (appointment) {
          appointment.status = 'concluido';
          appointment.saleId = sale.id;
          if (sale.subscriptionId && sale.subscriptionCreditServiceId) {
            appointment.subscriptionId = sale.subscriptionId;
            appointment.subscriptionCreditUsed = true;
            appointment.subscriptionCreditServiceId = sale.subscriptionCreditServiceId;
          }
        }
      }
      return next;
    });
    setSelectedDate(sale.date);
    setCheckout(null);
    msg.success(sale.pay === 'assinatura'
      ? 'Crédito de assinatura aplicado.'
      : sale.pay === 'fiado'
        ? `Atendimento lançado no fiado: ${money(sale.total)}`
        : `Atendimento recebido: ${money(sale.total)}`);
  };

  const recordDebtPayment = (debtId: string, amount: number, method: Exclude<PaymentMethod, 'fiado' | 'assinatura'>) => {
    if (activeRole !== 'owner') {
      msg.error('Somente a gerente pode registrar pagamentos.');
      return;
    }
    updateState((db) => {
      const debt = db.debts.find((item) => item.id === debtId);
      if (!debt || amount <= 0 || amount > debt.balance) return db;
      const next = structuredClone(db);
      const updatedDebt = next.debts.find((item) => item.id === debtId);
      if (!updatedDebt) return db;
      updatedDebt.balance = Math.max(0, Number((updatedDebt.balance - amount).toFixed(2)));
      updatedDebt.payments.push({ id: uid(), date: today(), amount, method });
      const sale = next.sales.find((item) => item.id === updatedDebt.saleId);
      if (sale) sale.paidTotal = Number(((sale.paidTotal ?? 0) + amount).toFixed(2));
      return next;
    });
    msg.success('Pagamento parcial registrado.');
  };

  const reverseSale = (sale: Sale) => {
    if (activeRole !== 'owner') {
      msg.error('Somente a gerente pode estornar faturamentos.');
      return;
    }
    if (stateRef.current.subscriptions.some((item) => item.paymentSaleId === sale.id)) {
      msg.error('A venda de uma assinatura não pode ser estornada. Se necessário, a gerente pode cancelar a assinatura.');
      return;
    }
    removeWithConfirm('Estornar atendimento?', 'O estoque e os pontos de fidelidade serão devolvidos.', () => {
      const debt = stateRef.current.debts.find((item) => item.saleId === sale.id);
      if (debt?.payments.length) {
        msg.error('Não é possível estornar um fiado que já recebeu pagamentos parciais.');
        return;
      }
      updateState((db) => {
        const next = structuredClone(db);
        sale.items.filter((item) => item.t === 'p').forEach((item) => {
          const product = next.products.find((entry) => entry.id === item.id);
          if (product) product.qty += item.qty;
        });
        const customer = sale.clientId ? next.clients.find((item) => item.id === sale.clientId) : undefined;
        if (customer) customer.points = Math.max(0, customer.points - (sale.earned ?? 0) + (sale.redeem ? next.config.ptsGoal : 0));
        if (sale.apptId) {
          const appointment = next.appts.find((item) => item.id === sale.apptId);
          if (appointment) {
            appointment.status = 'atendimento';
            delete appointment.saleId;
            delete appointment.subscriptionId;
            delete appointment.subscriptionCreditUsed;
            delete appointment.subscriptionCreditServiceId;
          }
        }
        next.sales = next.sales.filter((item) => item.id !== sale.id);
        next.debts = next.debts.filter((item) => item.saleId !== sale.id);
        return next;
      });
      msg.success('Atendimento estornado.');
    });
  };

  const exportBackup = () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(stateRef.current, null, 2)], { type: 'application/json' }));
    link.download = `backup-barbearia-${today()}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const importBackup = async (file: File) => {
    try {
      const restored = JSON.parse(await file.text()) as BarberState;
      if (!restored?.config || !Array.isArray(restored.pros) || !Array.isArray(restored.appts)) {
        throw new Error('O arquivo não contém um backup de barbearia válido.');
      }
      updateState(() => normalizeBarberState(restored));
      msg.success('Backup restaurado e sincronizado.');
    } catch (error) {
      msg.error(error instanceof Error ? error.message : 'Arquivo de backup inválido.');
    }
    return false;
  };

  const updateConfig = (values: Record<string, unknown>) => {
    if (activeRole !== 'owner') {
      msg.error('Somente a gerente pode alterar as configurações.');
      return;
    }
    updateState((db) => ({ ...db, config: { ...db.config, ...values } }));
    msg.success('Ajustes atualizados.');
  };

  const signOut = async () => {
    if (!client) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    if (savePending.current) await flushCloudState();
    const { error } = await client.auth.signOut();
    if (error) msg.error(`Não foi possível sair: ${error.message}`);
  };

  const menuItems: MenuProps['items'] = visibleNavigation.map(({ key, label, icon }) => ({
    key,
    label,
    icon,
  }));
  const content = (() => {
    if (!canViewPage(page)) {
      return <Alert type="warning" showIcon title="Você não tem acesso aos módulos desta barbearia." />;
    }
    switch (page) {
      case 'agenda':
        return (
          <AgendaPage
            state={state}
            date={selectedDate}
            onDate={setSelectedDate}
            canEdit={canEdit('agenda')}
            canBill={activeRole === 'owner'}
            onCreate={(defaults) => openAppointment(undefined, defaults)}
            onEdit={(appointment) => {
              if (appointment.subscriptionCreditUsed) {
                msg.warning('Estorne a comanda antes de alterar este atendimento coberto por assinatura.');
                return;
              }
              openAppointment(appointment);
            }}
            onCheckout={showCheckout}
            onMove={moveAppointment}
            onDelete={(appointment) => {
              if (appointment.subscriptionCreditUsed) {
                msg.error('Este atendimento consumiu crédito de assinatura e não pode ser excluído. Estorne a comanda para devolver o crédito.');
                return;
              }
              removeWithConfirm('Excluir agendamento?', appointment.clientName, () => updateState((db) => ({ ...db, appts: db.appts.filter((item) => item.id !== appointment.id) })));
            }}
          />
        );
      case 'caixa':
        return <CashPage state={state} role={activeRole} onCreate={() => showCheckout()} onReverse={reverseSale} onPayDebt={recordDebtPayment} />;
      case 'clientes':
        return <ClientsPage state={state} query={search} categoryFilter={clientCategoryFilter} onCategoryFilter={setClientCategoryFilter} canEdit={canEdit('clients')} onSearch={setSearch} onCreate={() => saveClient()} onEdit={saveClient} onDelete={(item) => removeWithConfirm('Excluir cliente?', item.name, () => updateState((db) => ({ ...db, clients: db.clients.filter((entry) => entry.id !== item.id) })))} />;
      case 'servicos':
        return <ServicesPage state={state} canEdit={canEdit('services')} onCreate={() => saveService()} onEdit={saveService} onDelete={(item) => removeWithConfirm('Excluir serviço?', item.name, () => updateState((db) => ({ ...db, services: db.services.filter((entry) => entry.id !== item.id) })))} />;
      case 'equipe':
        return <TeamPage state={state} canManage={activeRole === 'owner'} onCreate={() => saveProfessional()} onEdit={saveProfessional} onArchive={(person) => modal.confirm({
          title: 'Arquivar profissional?',
          content: `${person.name} será ocultado da equipe. O histórico e o vínculo de acesso serão preservados; arquivar não envia outro convite.`,
          okText: 'Arquivar',
          cancelText: 'Cancelar',
          onOk: () => updateState((db) => ({
            ...db,
            pros: db.pros.map((item) => item.id === person.id && !item.active ? { ...item, archived: true } : item),
          })),
        })} />;
      case 'assinaturas':
        return <SubscriptionsPage state={state} canManage={activeRole === 'owner'} onCreatePlan={() => savePlan()} onEditPlan={savePlan} onDeletePlan={(plan) => removeWithConfirm('Desativar plano?', plan.name, () => updateState((db) => ({ ...db, plans: db.plans.map((item) => item.id === plan.id ? { ...item, active: false } : item) })))} onCancelSubscription={(subscription) => modal.confirm({ title: 'Cancelar assinatura?', content: 'O cliente perde imediatamente os créditos ainda não usados. A cobrança já registrada não é estornada.', okText: 'Cancelar assinatura', okButtonProps: { danger: true }, cancelText: 'Manter', onOk: () => updateState((db) => ({ ...db, subscriptions: db.subscriptions.map((item) => item.id === subscription.id ? { ...item, status: 'cancelled', cancelledAt: today() } : item) })) })} onSubscribe={createSubscription} />;
      case 'estoque':
        return <InventoryPage state={state} canEdit={canEdit('inventory')} onCreate={() => saveProduct()} onEdit={saveProduct} onAdjust={(product, amount) => updateState((db) => ({ ...db, products: db.products.map((item) => item.id === product.id ? { ...item, qty: Math.max(0, item.qty + amount) } : item) }))} />;
      case 'fin':
        return <FinancePage state={state} role={activeRole} canEdit={canEdit('finance')} startDate={financeStartDate} endDate={financeEndDate} onPeriodChange={(start, end) => { setFinanceStartDate(start); setFinanceEndDate(end); }} onCheckout={showCheckout} onAdd={() => saveExpense()} onDelete={(expense) => removeWithConfirm('Excluir despesa?', expense.desc, () => updateState((db) => ({ ...db, expenses: db.expenses.filter((item) => item.id !== expense.id) })))} />;
      case 'self':
        return <SelfBookingPage state={state} onBook={() => setBookingOpen(true)} canBook={canEdit('self')} />;
      case 'acessos':
        return activeRole === 'owner' && client
          ? <AccessControlPage client={client} shopId={shopId} professionals={pros} />
          : <Alert type="warning" showIcon title="Apenas a gerente pode administrar os acessos." />;
      case 'ajustes':
        return <SettingsPage
          state={state}
          role={activeRole}
          syncStatus={syncStatus}
          legacyAvailable={!!legacyState && activeRole === 'owner'}
          onConfig={updateConfig}
          onExport={exportBackup}
          onImport={importBackup}
          onImportLegacy={() => modal.confirm({
            title: 'Importar dados locais anteriores?',
            content: 'Isso substituirá os dados compartilhados atuais. Baixe um backup primeiro e confirme que os dados locais pertencem a esta barbearia.',
            okText: 'Importar cache',
            cancelText: 'Cancelar',
            onOk: () => {
              if (!legacyState) return;
              updateState(() => ({ ...legacyState, meta: { demo: false } }));
              setLegacyState(null);
              localStorage.removeItem('ar_barbearia_legacy_migration');
              msg.success('Dados locais importados.');
            },
          })}
          onReset={resetBarbershop}
          onRetry={() => {
            saveBlocked.current = false;
            savePending.current = true;
            void flushCloudState();
          }}
          onReload={() => modal.confirm({
            title: 'Descartar e carregar dados atualizados?',
            content: 'Baixe um backup das alterações locais antes de continuar.',
            okText: 'Atualizar dados',
            cancelText: 'Cancelar',
            onOk: () => window.location.reload(),
          })}
          onExportBackup={exportBackup}
        />;
    }
  })();

  return (
    <ConfigProvider
      locale={ptBR}
      theme={{
        algorithm: visualThemes[state.config.theme]?.light ? theme.defaultAlgorithm : theme.darkAlgorithm,
        token: {
          colorPrimary: state.config.accent || visualThemes[state.config.theme]?.accent || '#c9974a',
          colorInfo: state.config.accent || visualThemes[state.config.theme]?.accent || '#c9974a',
          colorBgBase: visualThemes[state.config.theme]?.background || '#17120f',
          colorBgContainer: visualThemes[state.config.theme]?.panel || '#231b15',
          colorBgElevated: visualThemes[state.config.theme]?.panel || '#2c221a',
          colorBorder: visualThemes[state.config.theme]?.light ? '#cdbd9c' : '#49392b',
          colorText: visualThemes[state.config.theme]?.light ? '#2b2118' : '#f1e6d2',
          colorTextSecondary: visualThemes[state.config.theme]?.light ? '#7a6a52' : '#a8977d',
          borderRadius: 7,
          fontFamily: "'DM Sans', system-ui, sans-serif",
        },
      }}
    >
      {contextHolder}
      {modalContextHolder}
      {passwordFlow && session ? (
        <PasswordSetupScreen
          client={client}
          onComplete={() => {
            setPasswordFlow(false);
            clearPasswordRedirect();
          }}
          onSignOut={() => {
            setPasswordFlow(false);
            clearPasswordRedirect();
            void client?.auth.signOut();
          }}
        />
      ) : !authenticated ? (
        <AuthScreen
          client={client}
          ready={authReady}
          session={session}
          workspaceError={workspaceError}
          pwaInstalled={pwaInstalled}
          pwaInstallPrompt={pwaInstallPrompt}
          onPwaInstallPromptConsumed={(installed) => {
            setPwaInstallPrompt(null);
            if (installed) setPwaInstalled(true);
          }}
          onSignedIn={setSession}
          onSignOut={() => {
            setPasswordFlow(false);
            clearPasswordRedirect();
            void client?.auth.signOut();
          }}
        />
      ) : (
        <Layout
          className={`app-layout ${visualThemes[state.config.theme]?.light ? 'light-theme' : ''}`}
          style={{
            '--app-bg': visualThemes[state.config.theme]?.background || '#17120f',
            '--app-panel': visualThemes[state.config.theme]?.panel || '#1e1714',
            '--app-accent': state.config.accent || visualThemes[state.config.theme]?.accent || '#c9974a',
            '--brand-photo': `url("${barbershopPhoto}")`,
            '--font-heading': state.config.font === 'bebas' ? "'Bebas Neue', sans-serif" : state.config.font === 'rye' ? "'Rye', serif" : state.config.font === 'oswald' ? "'Oswald', sans-serif" : "'Playfair Display', serif",
            '--app-radius': `${state.config.radius ?? 6}px`,
          } as React.CSSProperties}
        >
          <Sider className={`app-sider ${mobileNav ? 'mobile-open' : ''}`} width={230}>
            <div className="barber-pole" aria-hidden="true" />
            <div className="brand">
              {state.config.logo ? (
                <img className="brand-logo" src={state.config.logo} alt={state.config.name} />
              ) : (
                <div className="brand-fallback">
                  <Avatar size={50} style={{ background: '#c9974a', color: '#1b130c', fontWeight: 800 }}>
                    {state.config.emoji || '✂'}
                  </Avatar>
                  <Title level={5}>{state.config.name}</Title>
                </div>
              )}
              <Text className="brand-tagline">{state.config.tagline}</Text>
            </div>
            <Menu
              theme="dark"
              mode="inline"
              selectedKeys={[page]}
              items={menuItems}
              onClick={({ key }) => { setPage(key as PageKey); setMobileNav(false); }}
            />
            <div className="sider-footer">
              <Text type="secondary" ellipsis>{syncStatus}</Text>
              <Button icon={<LogoutOutlined />} type="text" block onClick={() => void signOut()}>Sair da conta</Button>
            </div>
          </Sider>
          <Layout>
            <Header className="topbar">
              <Button
                className="mobile-menu"
                icon={mobileNav ? <MenuFoldOutlined /> : <MenuUnfoldOutlined />}
                onClick={() => setMobileNav((open) => !open)}
              />
              <Space>
                <Text strong>{state.config.name}</Text>
                <Tag color={syncStatus.startsWith('Sincronizado') ? 'green' : 'gold'}>{syncStatus || 'Conectado'}</Tag>
              </Space>
              <Space className="topbar-actions">
                <Text className="user-email" type="secondary">{session?.user.email}</Text>
                <PwaInstallAction
                  installed={pwaInstalled}
                  prompt={pwaInstallPrompt}
                  onPromptConsumed={(installed) => {
                    setPwaInstallPrompt(null);
                    if (installed) setPwaInstalled(true);
                  }}
                />
                <Button size="small" icon={<LockOutlined />} onClick={() => setPasswordModalOpen(true)}>
                  <span className="mobile-action-label">Alterar senha</span>
                </Button>
                <Button size="small" icon={<LogoutOutlined />} aria-label="Sair da conta" onClick={() => void signOut()}>
                  <span className="mobile-action-label">Sair</span>
                </Button>
              </Space>
            </Header>
            <Content className="page-content">
              {syncError && <Alert type="error" showIcon className="section-card" title="Falha ao sincronizar alterações" description={`As alterações não foram salvas na nuvem: ${syncError}. Não recarregue nem feche esta tela antes de verificar a recuperação dos dados.`} />}
              {content}
            </Content>
          </Layout>
          {mobileNav && <div className="mobile-scrim" onClick={() => setMobileNav(false)} />}
          {editor && (
            <EditorModal
              editor={editor}
              onClose={() => setEditor(null)}
              onInvalid={() => msg.error('Confira os campos obrigatórios destacados.')}
              onSave={(values) => {
                if (editor.onSave({ ...editor.values, ...values }) !== false) setEditor(null);
              }}
            />
          )}
          {checkout && <CheckoutModal state={state} appointment={checkout.appointment} onClose={() => setCheckout(null)} onFinish={finishSale} />}
          {passwordModalOpen && client && <PasswordChangeModal client={client} onClose={() => setPasswordModalOpen(false)} />}
          <BookingModal open={bookingOpen} state={state} onClose={() => setBookingOpen(false)} onSave={(appointment) => {
            const savedAppointment = canEdit('clients') ? appointment : { ...appointment, clientId: null };
            updateState((db) => ({ ...db, clients: savedAppointment.clientId && !db.clients.some((item) => item.id === savedAppointment.clientId) ? [...db.clients, {
              id: savedAppointment.clientId, name: savedAppointment.clientName, phone: savedAppointment.phone, birth: '', notes: '', points: 0, created: today(), categories: [],
            }] : db.clients, appts: [...db.appts, savedAppointment] }));
            setBookingOpen(false);
            msg.success('Horário reservado.');
          }} />
        </Layout>
      )}
    </ConfigProvider>
  );
}

function PwaInstallAction({ installed, prompt, onPromptConsumed, floating = false }: PwaInstallActionProps) {
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [installError, setInstallError] = useState('');

  if (installed) return null;

  const install = async () => {
    if (!prompt) {
      setInstructionsOpen(true);
      return;
    }

    setInstalling(true);
    try {
      await prompt.prompt();
      const { outcome } = await prompt.userChoice;
      onPromptConsumed(outcome === 'accepted');
      if (outcome === 'dismissed') setInstructionsOpen(true);
    } catch {
      onPromptConsumed(false);
      setInstallError('O navegador não conseguiu iniciar a instalação. Você pode seguir as instruções abaixo.');
      setInstructionsOpen(true);
    } finally {
      setInstalling(false);
    }
  };

  return (
    <>
      <Button
        className={floating ? 'pwa-floating-action' : 'pwa-header-action'}
        type={floating ? 'default' : 'text'}
        size="small"
        shape={floating ? 'circle' : undefined}
        icon={<DownloadOutlined />}
        aria-label="Instalar Barbershow"
        title="Instalar Barbershow"
        loading={installing}
        onClick={() => void install()}
      >
        {!floating && <span className="mobile-action-label">Instalar app</span>}
      </Button>
      <Modal
        title="Instale o Barbershow"
        open={instructionsOpen}
        onCancel={() => setInstructionsOpen(false)}
        footer={<Button type="primary" onClick={() => setInstructionsOpen(false)}>Entendi</Button>}
      >
        <Space orientation="vertical" size={4}>
          {installError && <Alert type="warning" showIcon title={installError} />}
          <Text strong>iPhone ou iPad</Text>
          <Typography.Paragraph>
            Abra esta página no Safari, toque em Compartilhar e escolha Adicionar à Tela de Início.
          </Typography.Paragraph>
          <Text strong>Android ou computador</Text>
          <Typography.Paragraph>
            Use o menu do navegador e escolha Instalar app ou Adicionar à tela inicial, quando disponível.
          </Typography.Paragraph>
        </Space>
      </Modal>
    </>
  );
}

function AuthScreen({
  client,
  ready,
  session,
  workspaceError,
  pwaInstalled,
  pwaInstallPrompt,
  onPwaInstallPromptConsumed,
  onSignedIn,
  onSignOut,
}: {
  client: SupabaseClient | null;
  ready: boolean;
  session: Session | null;
  workspaceError: string;
  pwaInstalled: boolean;
  pwaInstallPrompt: PwaInstallPromptEvent | null;
  onPwaInstallPromptConsumed: (installed: boolean) => void;
  onSignedIn: (session: Session | null) => void;
  onSignOut: () => void;
}) {
  const [messageApi, holder] = message.useMessage();
  const [signUp, setSignUp] = useState(false);
  const [accountType, setAccountType] = useState<'owner' | 'staff'>('owner');
  const [busy, setBusy] = useState(false);
  const [resetMessage, setResetMessage] = useState('');
  const [form] = Form.useForm();

  const submit = async (values: { email: string; password: string; shopName?: string }) => {
    if (!client) return;
    setBusy(true);
    try {
      const result = signUp
        ? await client.auth.signUp({
            email: values.email,
            password: values.password,
            options: {
              data: {
                barbershow_owner_signup: accountType === 'owner',
                barbershop_name: values.shopName?.trim() ?? '',
              },
            },
          })
        : await client.auth.signInWithPassword({ email: values.email, password: values.password });
      if (result.error) throw result.error;
      if (signUp && !result.data.session) {
        messageApi.success('Conta criada. Confirme o e-mail e entre para carregar a barbearia.');
        setSignUp(false);
        form.resetFields();
      } else {
        onSignedIn(result.data.session);
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'Não foi possível autenticar.';
      messageApi.error(
        detail.toLowerCase().includes('fetch')
          ? 'Não foi possível conectar ao Supabase. Confira a Project URL e a chave pública em frontend/.env.local e reinicie o Vite.'
          : detail,
      );
    } finally {
      setBusy(false);
    }
  };

  const requestPasswordReset = async () => {
    if (!client) return;
    try {
      const { email } = await form.validateFields(['email']);
      setBusy(true);
      const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: passwordRedirectUrl() });
      if (error) throw error;
      setResetMessage('Se esse e-mail estiver cadastrado, você receberá um link para redefinir a senha.');
    } catch (error) {
      if (error && typeof error === 'object' && 'errorFields' in error) return;
      messageApi.error(error instanceof Error ? error.message : 'Não foi possível solicitar a redefinição.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      {holder}
      <Card className="auth-card">
        <div className="auth-heading">
          <Avatar size={62} style={{ background: '#c9974a', color: '#1b130c', fontSize: 28 }}>✂</Avatar>
          <Title level={2}>Barbershow</Title>
          <Text type="secondary">{signUp ? 'Crie seu acesso à barbearia.' : 'Gestão da sua barbearia, em qualquer dispositivo.'}</Text>
        </div>
        {!ready && <Alert type="info" showIcon title="Conectando…" />}
        {!client && (
          <Alert
            type="warning"
            showIcon
            title="Configure o Supabase para acessar."
            description="Defina VITE_SUPABASE_URL e a chave pública anon/publishable (não a senha do banco nem service_role) em VITE_SUPABASE_ANON_KEY no arquivo .env.local e reinicie o Vite."
          />
        )}
        {workspaceError && <Alert type="error" showIcon title={workspaceError} style={{ marginTop: 16 }} />}
        {resetMessage && <Alert type="success" showIcon title={resetMessage} />}
        {workspaceError && session && <Button onClick={onSignOut}>Sair desta conta</Button>}
        {client && (
          <Form form={form} layout="vertical" onFinish={(values) => void submit(values)} requiredMark={false}>
            <Form.Item name="email" label="E-mail" rules={[{ required: true }, { type: 'email' }]}>
              <Input size="large" autoComplete="email" />
            </Form.Item>
            <Form.Item name="password" label="Senha" rules={[{ required: true }, { min: 8, message: 'Use ao menos 8 caracteres.' }]}>
              <Input.Password size="large" autoComplete={signUp ? 'new-password' : 'current-password'} />
            </Form.Item>
            {signUp && (
              <>
                <Form.Item label="Tipo de conta">
                  <Select value={accountType} onChange={setAccountType} options={[
                    { value: 'owner', label: 'Criar uma barbearia' },
                    { value: 'staff', label: 'Fazer parte de uma equipe existente' },
                  ]} />
                </Form.Item>
                {accountType === 'owner' && (
                  <Form.Item name="shopName" label="Nome da barbearia" rules={[{ required: true, whitespace: true }, { max: 120 }]}>
                    <Input size="large" maxLength={120} />
                  </Form.Item>
                )}
              </>
            )}
            <Button type="primary" htmlType="submit" size="large" block loading={busy} icon={<LockOutlined />}>
              {signUp ? 'Criar conta' : 'Entrar'}
            </Button>
            <Button type="link" block onClick={() => { setSignUp((value) => !value); form.resetFields(); }}>
              {signUp ? 'Já tenho uma conta' : 'Criar conta'}
            </Button>
            {!signUp && <Button type="link" block disabled={busy} onClick={() => void requestPasswordReset()}>
              Esqueci minha senha
            </Button>}
          </Form>
        )}
      </Card>
      <PwaInstallAction
        floating
        installed={pwaInstalled}
        prompt={pwaInstallPrompt}
        onPromptConsumed={onPwaInstallPromptConsumed}
      />
    </div>
  );
}

function passwordRedirectUrl() {
  const url = new URL(window.location.href);
  url.search = '?auth=password';
  url.hash = '';
  return url.toString();
}

function clearPasswordRedirect() {
  const url = new URL(window.location.href);
  url.searchParams.delete('auth');
  url.hash = '';
  window.history.replaceState(null, '', `${url.pathname}${url.search}`);
}

function PasswordSetupScreen({
  client,
  onComplete,
  onSignOut,
}: {
  client: SupabaseClient | null;
  onComplete: () => void;
  onSignOut: () => void;
}) {
  const [messageApi, holder] = message.useMessage();
  const [busy, setBusy] = useState(false);
  const [form] = Form.useForm();
  return <div className="auth-page">
    {holder}
    <Card className="auth-card">
      <div className="auth-heading">
        <Avatar size={62} style={{ background: '#c9974a', color: '#1b130c', fontSize: 28 }}>✂</Avatar>
        <Title level={2}>Defina sua senha</Title>
        <Text type="secondary">Escolha uma senha pessoal para acessar a barbearia.</Text>
      </div>
      <Form form={form} layout="vertical" onFinish={async (values: { password: string }) => {
        if (!client) return;
        setBusy(true);
        const { error } = await client.auth.updateUser({ password: values.password });
        if (error) {
          messageApi.error(`Não foi possível alterar a senha: ${error.message}`);
          setBusy(false);
          return;
        }
        messageApi.success('Senha definida com sucesso.');
        onComplete();
        setBusy(false);
      }}>
        <Form.Item name="password" label="Nova senha" rules={[{ required: true }, { min: 8, message: 'Use ao menos 8 caracteres.' }]}>
          <Input.Password autoComplete="new-password" />
        </Form.Item>
        <Form.Item name="confirmPassword" label="Confirme a senha" dependencies={['password']} rules={[
          { required: true },
          ({ getFieldValue }) => ({
            validator(_, value) {
              return !value || getFieldValue('password') === value
                ? Promise.resolve()
                : Promise.reject(new Error('As senhas não coincidem.'));
            },
          }),
        ]}>
          <Input.Password autoComplete="new-password" />
        </Form.Item>
        <Button type="primary" htmlType="submit" block loading={busy}>Salvar senha</Button>
        <Button type="link" block disabled={busy} onClick={onSignOut}>Sair</Button>
      </Form>
    </Card>
  </div>;
}

function PasswordChangeModal({ client, onClose }: { client: SupabaseClient; onClose: () => void }) {
  const [messageApi, holder] = message.useMessage();
  const [busy, setBusy] = useState(false);
  const [form] = Form.useForm();
  return <>
    {holder}
    <Modal
      title="Alterar senha"
      open
      width="min(440px, calc(100vw - 24px))"
      onCancel={onClose}
      onOk={() => form.submit()}
      okText="Salvar senha"
      cancelText="Cancelar"
      confirmLoading={busy}
      destroyOnHidden
    >
      <Form form={form} layout="vertical" onFinish={async (values: { password: string }) => {
        setBusy(true);
        const { error } = await client.auth.updateUser({ password: values.password });
        if (error) {
          messageApi.error(`Não foi possível alterar a senha: ${error.message}`);
          setBusy(false);
          return;
        }
        messageApi.success('Senha alterada com sucesso.');
        onClose();
        setBusy(false);
      }}>
        <Form.Item name="password" label="Nova senha" rules={[{ required: true }, { min: 8, message: 'Use ao menos 8 caracteres.' }]}>
          <Input.Password autoComplete="new-password" />
        </Form.Item>
        <Form.Item name="confirmPassword" label="Confirme a senha" dependencies={['password']} rules={[
          { required: true },
          ({ getFieldValue }) => ({
            validator(_, value) {
              return !value || getFieldValue('password') === value
                ? Promise.resolve()
                : Promise.reject(new Error('As senhas não coincidem.'));
            },
          }),
        ]}>
          <Input.Password autoComplete="new-password" />
        </Form.Item>
      </Form>
    </Modal>
  </>;
}

function EditorModal({
  editor,
  onClose,
  onInvalid,
  onSave,
}: {
  editor: EditorState;
  onClose: () => void;
  onInvalid: () => void;
  onSave: (values: Record<string, unknown>) => void;
}) {
  const [form] = Form.useForm();
  useEffect(() => {
    form.setFieldsValue(editor.values);
  }, [editor, form]);
  return (
    <Modal title={editor.title} open onCancel={onClose} onOk={() => form.submit()} okText="Salvar" cancelText="Cancelar" destroyOnHidden>
      <Form form={form} layout="vertical" onFinish={onSave} onFinishFailed={({ errorFields }) => {
        if (errorFields[0]) form.scrollToField(errorFields[0].name, { focus: true });
        onInvalid();
      }}>
        {editor.fields.map((field) => {
          const kind = field.type ?? 'text';
          const rules = field.required ? [{ required: true, message: `${field.label} é obrigatório.` }] : [];
          let control: React.ReactNode;
          if (kind === 'number') control = <InputNumber min={field.min} max={field.max} precision={field.name === 'cycleMonths' ? 0 : undefined} style={{ width: '100%' }} />;
          else if (kind === 'select') control = <Select options={field.options} disabled={field.disabled} />;
          else if (kind === 'multi') control = <Select mode="multiple" options={field.options} />;
          else if (kind === 'choices') control = <Checkbox.Group aria-label={field.label} className="editor-choices" options={field.options} />;
          else if (kind === 'client') control = (
            <AutoComplete
              placeholder="Digite ou selecione um cliente"
              options={(field.clients ?? []).map((customer) => ({
                value: customer.id,
                label: customer.phone ? `${customer.name} · ${customer.phone}` : customer.name,
              }))}
              filterOption={(input, option) => String(option?.label ?? '').toLowerCase().includes(input.toLowerCase())}
              onChange={(value) => {
                const selected = field.clients?.find((customer) => customer.id === form.getFieldValue('clientId'));
                if (selected && selected.name !== value) form.setFieldValue('clientId', null);
              }}
              onSelect={(id) => {
                const customer = field.clients?.find((item) => item.id === id);
                if (customer) form.setFieldsValue({ clientName: customer.name, clientId: customer.id, phone: customer.phone, categories: clientCategoriesFor(customer) });
              }}
            />
          );
          else if (kind === 'hidden') control = <Input type="hidden" />;
          else if (kind === 'textarea') control = <Input.TextArea rows={3} />;
          else if (kind === 'checkbox') control = <Switch />;
          else if (kind === 'date') control = <Input type="date" />;
          else if (kind === 'time') control = <Input type="time" />;
          else if (kind === 'color') control = <Input type="color" />;
          else control = <Input />;
          return (
            <Form.Item key={field.name} name={field.name} label={field.label} hidden={kind === 'hidden'} extra={field.help} rules={[
              ...rules,
              ...(kind === 'client' ? [{ whitespace: true, message: 'Informe o nome do cliente.' }] : []),
              ...(field.name === 'cycleMonths'
                ? [{ type: 'number' as const, min: 1, max: 12, message: 'O ciclo precisa ser um número inteiro entre 1 e 12.' }]
                : []),
            ]} valuePropName={kind === 'checkbox' ? 'checked' : 'value'}>
              {control}
            </Form.Item>
          );
        })}
      </Form>
    </Modal>
  );
}

function PageHeading({ title, subtitle, action }: { title: string; subtitle?: string; action?: React.ReactNode }) {
  return <div className="page-heading"><div><Title level={2}>{title}</Title>{subtitle && <Text type="secondary">{subtitle}</Text>}</div>{action}</div>;
}

function AgendaPage({
  state,
  date,
  onDate,
  canEdit,
  canBill,
  onCreate,
  onEdit,
  onCheckout,
  onMove,
  onDelete,
}: {
  state: BarberState;
  date: string;
  onDate: (date: string) => void;
  canEdit: boolean;
  canBill: boolean;
  onCreate: (defaults?: Partial<AppointmentDraft>) => void;
  onEdit: (appointment: Appointment) => void;
  onCheckout: (appointment: Appointment) => void;
  onMove: (appointment: Appointment, targetProId: string, targetStart: number) => void;
  onDelete: (appointment: Appointment) => void;
}) {
  const [viewportHeight, setViewportHeight] = useState(() => window.innerHeight);
  const [currentTime, setCurrentTime] = useState(() => new Date());
  const [professionalFilter, setProfessionalFilter] = useState('');
  const [draggingAppointmentId, setDraggingAppointmentId] = useState<string | null>(null);
  const pointerDrag = useRef<{ id: string; pointerId: number; x: number; y: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  useEffect(() => {
    const updateViewportHeight = () => setViewportHeight(window.innerHeight);
    window.addEventListener('resize', updateViewportHeight);
    const clockTimer = window.setInterval(() => setCurrentTime(new Date()), 60_000);
    return () => {
      window.removeEventListener('resize', updateViewportHeight);
      window.clearInterval(clockTimer);
    };
  }, []);
  const dayAppointments = state.appts.filter((item) => item.date === date && item.status !== 'cancelado').sort((a, b) => a.start - b.start);
  const allProfessionals = state.pros.filter((person) => person.active || dayAppointments.some((item) => item.proId === person.id));
  const selectedProfessionalId = professionalFilter === 'all' || allProfessionals.some((person) => person.id === professionalFilter)
    ? professionalFilter
    : allProfessionals[0]?.id ?? 'all';
  const professionals = selectedProfessionalId === 'all'
    ? allProfessionals
    : allProfessionals.filter((person) => person.id === selectedProfessionalId);
  const selectedActiveProfessional = state.pros.find((person) => person.id === selectedProfessionalId && person.active);
  const appointments = selectedProfessionalId === 'all'
    ? dayAppointments
    : dayAppointments.filter((item) => item.proId === selectedProfessionalId);
  const expected = appointments.filter((item) => item.status !== 'faltou').reduce((sum, item) =>
    sum + item.services.reduce((subtotal, id) => subtotal + (state.services.find((service) => service.id === id)?.price ?? 0), 0), 0);
  const birthdays = state.clients.filter((item) => item.birth && item.birth.slice(5) === date.slice(5));
  const nowMinutes = currentTime.getHours() * 60 + currentTime.getMinutes();
  const next = date === today()
    ? appointments.find((item) => item.start >= nowMinutes && ['agendado', 'confirmado'].includes(item.status))
    : undefined;
  const open = minutes(state.config.open);
  const close = minutes(state.config.close);
  const slot = Math.max(1, state.config.slot);
  const timelineDuration = Math.max(0, close - open);
  const pixelsPerMinute = timelineDuration > 0
    ? Math.min(1, Math.max(0.6, (viewportHeight - 290) / timelineDuration))
    : 1;
  const timelineHeight = timelineDuration * pixelsPerMinute;
  const timelineAppointments = appointments.filter((item) => item.start < close && item.start + Math.max(1, item.dur) > open);
  const dateLabel = new Date(`${date}T12:00:00`).toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const shiftDate = (offset: number) => {
    const shifted = new Date(`${date}T12:00:00`);
    shifted.setDate(shifted.getDate() + offset);
    onDate(`${shifted.getFullYear()}-${String(shifted.getMonth() + 1).padStart(2, '0')}-${String(shifted.getDate()).padStart(2, '0')}`);
  };
  const statusColors: Record<AppointmentStatus, string> = {
    agendado: '#a88b62',
    confirmado: '#5fa8d3',
    atendimento: '#dca54c',
    concluido: '#75956a',
    faltou: '#d0645a',
    cancelado: '#888888',
  };
  const hourLabels: number[] = [];
  for (let hour = Math.ceil(open / 60) * 60; hour < close; hour += 60) hourLabels.push(hour);

  return (
    <>
      <PageHeading
        title={`${dateLabel.charAt(0).toLocaleUpperCase('pt-BR')}${dateLabel.slice(1)}`}
        subtitle={`${state.config.name} · ${appointments.length} agendamento(s)`}
        action={(
          <Space wrap className="agenda-date-nav">
            {allProfessionals.length > 0 && (
              <Select
                aria-label="Filtrar por barbeiro"
                className="agenda-professional-filter"
                popupMatchSelectWidth={false}
                classNames={{ popup: { root: 'agenda-professional-dropdown' } }}
                styles={{ popup: { root: { maxWidth: 'calc(100vw - 24px)' } } }}
                value={selectedProfessionalId}
                onChange={setProfessionalFilter}
                options={[
                  { value: 'all', label: 'Todos os barbeiros' },
                  ...allProfessionals.map((person) => ({ value: person.id, label: person.name })),
                ]}
              />
            )}
            <Button aria-label="Dia anterior" onClick={() => shiftDate(-1)}>‹</Button>
            <Button onClick={() => onDate(today())}>Hoje</Button>
            <Button aria-label="Próximo dia" onClick={() => shiftDate(1)}>›</Button>
            <Input type="date" aria-label="Escolher data" value={date} onChange={(event) => onDate(event.target.value)} />
            {canEdit && <Button type="primary" icon={<PlusOutlined />} onClick={() => onCreate(selectedActiveProfessional ? { proId: selectedActiveProfessional.id } : undefined)}>Agendar</Button>}
          </Space>
        )}
      />
      {state.meta.demo && <Alert className="agenda-demo-alert" banner type="info" title="Você está vendo dados de exemplo. Quando quiser começar do zero, vá em Ajustes → Dados → Limpar tudo." />}
      <div className="agenda-summary">
        <span>Previsto <b>{money(expected)}</b></span>
        {next && <span>Próximo <b>{clock(next.start)} · {next.clientName}</b></span>}
        {birthdays.length > 0 && <span>🎂 Aniversário: <b>{birthdays.map((item) => item.name.split(' ')[0]).join(', ')}</b></span>}
      </div>
      <div className="agenda-label-legend" aria-label="Legenda de etiquetas">
        <Tag color="gold">VIP</Tag>
        <Tag color="blue">Novo cliente</Tag>
        <Tag color="purple">★ Assinante</Tag>
        <Tag color="red">Fiado</Tag>
        <Tag>Encaixe</Tag>
      </div>
      {dayIsClosed(state.config, date) ? (
        <Alert type="warning" showIcon title="A barbearia está fechada neste dia." />
      ) : professionals.length === 0 ? (
        <EmptyState text="Cadastre profissionais ativos na aba Equipe para montar a agenda." />
      ) : timelineDuration === 0 ? (
        <Alert type="error" showIcon title="O horário de fechamento precisa ser posterior ao de abertura. Ajuste o funcionamento em Ajustes." />
      ) : (
        <div className="agenda-scroll">
          <div className="agenda-grid agenda-header" style={{ gridTemplateColumns: `var(--agenda-time-column, 58px) repeat(${professionals.length}, minmax(var(--agenda-professional-min-width, 190px), 1fr))` }}>
            <div className="agenda-time-spacer" />
            {professionals.map((person) => (
              <div className="agenda-professional-header" key={person.id}>
                <i style={{ backgroundColor: person.color }} />
                {person.name}
              </div>
            ))}
          </div>
          <div className="agenda-grid agenda-body" style={{ gridTemplateColumns: `var(--agenda-time-column, 58px) repeat(${professionals.length}, minmax(var(--agenda-professional-min-width, 190px), 1fr))` }}>
            <div className="agenda-time-track" style={{ height: timelineHeight }}>
              {hourLabels.map((hour) => (
                <span key={hour} style={{ top: (hour - open) * pixelsPerMinute }}>{clock(hour)}</span>
              ))}
            </div>
            {professionals.map((person) => (
              <div
                className="agenda-column"
                key={person.id}
                data-agenda-pro-id={person.id}
                style={{ height: timelineHeight, '--agenda-slot-height': `${slot * pixelsPerMinute}px`, cursor: canEdit ? 'cell' : 'default' } as React.CSSProperties}
                onClick={(event) => {
                  if (!canEdit) return;
                  const offset = event.clientY - event.currentTarget.getBoundingClientRect().top;
                  const start = open + Math.floor(offset / (slot * pixelsPerMinute)) * slot;
                  if (start < close) onCreate({ start, proId: person.id });
                }}
              >
                {timelineAppointments.filter((item) => item.proId === person.id).map((item) => {
                  const top = Math.max(0, item.start - open) * pixelsPerMinute;
                  const visibleDuration = Math.min(close, item.start + Math.max(1, item.dur)) - Math.max(open, item.start);
                  const height = Math.max(26, visibleDuration * pixelsPerMinute);
                  const status = appointmentStatuses.find((entry) => entry.value === item.status)?.label ?? item.status;
                  const serviceNames = item.services.map((id) => state.services.find((service) => service.id === id)?.name).filter(Boolean).join(' + ');
                  const customer = state.clients.find((client) => client.id === item.clientId);
                  const categories = item.clientCategories ?? clientCategoriesFor(customer);
                  const badges = [
                    ...categories.map((category) => {
                      const option = clientCategoryOptions.find((entry) => entry.value === category);
                      return { className: category, text: option?.label ?? category };
                    }),
                    ...(item.label === 'encaixe' ? [{ className: 'encaixe', text: 'Encaixe' }] : []),
                  ];
                  const appointmentCategory = categories.includes('debt')
                    ? 'debt'
                    : categories[0] ?? (item.label === 'encaixe' ? 'encaixe' : null);
                  const actionItems: NonNullable<MenuProps['items']> = [];
                  const canEditAppointment = canEdit && (canBill || item.status !== 'concluido');
                  const canMoveAppointment = canEditAppointment && !item.saleId && !item.subscriptionCreditUsed;
                  if (canEditAppointment) actionItems.push({ key: 'edit', label: 'Editar agendamento' });
                  actionItems.push({ key: 'whatsapp', label: 'Enviar WhatsApp', disabled: !item.phone });
                  if (canBill && !item.saleId && !['faltou', 'cancelado'].includes(item.status)) actionItems.push({ key: 'checkout', label: 'Fechar comanda' });
                  if (canEditAppointment) actionItems.push({ type: 'divider' }, { key: 'delete', label: 'Excluir', danger: true });
                  return (
                    <div
                      className={`agenda-appointment ${item.status}${appointmentCategory ? ` label-${appointmentCategory}` : ''}${draggingAppointmentId === item.id ? ' dragging' : ''}`}
                      key={item.id}
                      onClick={(event) => event.stopPropagation()}
                      style={{
                        top,
                        height,
                        borderLeftColor: categories.includes('debt') ? '#ed6b6b' : person.color,
                        '--agenda-status-color': statusColors[item.status],
                      } as React.CSSProperties}
                    >
                      <button
                        className="agenda-appointment-main"
                        type="button"
                        disabled={!canEditAppointment}
                        style={{
                          touchAction: canMoveAppointment ? 'none' : 'auto',
                          cursor: canMoveAppointment ? draggingAppointmentId === item.id ? 'grabbing' : 'grab' : undefined,
                        }}
                        onPointerDown={(event) => {
                          if (!canMoveAppointment || (event.pointerType === 'mouse' && event.button !== 0)) return;
                          event.stopPropagation();
                          pointerDrag.current = { id: item.id, pointerId: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
                          event.currentTarget.setPointerCapture(event.pointerId);
                        }}
                        onPointerMove={(event) => {
                          const drag = pointerDrag.current;
                          if (!drag || drag.id !== item.id || drag.pointerId !== event.pointerId) return;
                          if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) >= 8) {
                            drag.moved = true;
                            setDraggingAppointmentId(item.id);
                          }
                          if (drag.moved) event.preventDefault();
                        }}
                        onPointerUp={(event) => {
                          const drag = pointerDrag.current;
                          if (!drag || drag.id !== item.id || drag.pointerId !== event.pointerId) return;
                          pointerDrag.current = null;
                          if (!drag.moved) return;
                          event.preventDefault();
                          suppressClick.current = true;
                          window.setTimeout(() => { suppressClick.current = false; }, 0);
                          setDraggingAppointmentId(null);
                          const targetColumn = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-agenda-pro-id]');
                          const targetProId = targetColumn?.dataset.agendaProId;
                          if (!targetColumn || !targetProId) return;
                          const stepHeight = slot * pixelsPerMinute;
                          const offset = event.clientY - targetColumn.getBoundingClientRect().top;
                          const snappedStart = open + Math.floor(offset / stepHeight) * slot;
                          const latestStart = open + Math.floor((close - item.dur - open) / slot) * slot;
                          if (latestStart < open) {
                            onMove(item, targetProId, close - item.dur);
                            return;
                          }
                          onMove(item, targetProId, Math.min(snappedStart, latestStart));
                        }}
                        onPointerCancel={() => {
                          pointerDrag.current = null;
                          setDraggingAppointmentId(null);
                        }}
                        onClick={(event) => {
                          event.stopPropagation();
                          if (suppressClick.current) {
                            event.preventDefault();
                            suppressClick.current = false;
                            return;
                          }
                          onEdit(item);
                        }}
                      >
                        <span className="agenda-appointment-time">{clock(item.start)}–{clock(item.start + item.dur)}</span>
                        <b>{item.clientName || 'Sem nome'}</b>
                        <span className="agenda-appointment-services">{serviceNames}</span>
                      </button>
                      <span className="agenda-appointment-status">{status}</span>
                      {badges.length > 0 && <span className="agenda-appointment-badges">
                        {badges.map((badge) => <span className={`agenda-appointment-badge ${badge.className}`} key={badge.className}>{badge.text}</span>)}
                      </span>}
                      <Dropdown
                        trigger={['click']}
                        menu={{
                          items: actionItems,
                          onClick: ({ key, domEvent }) => {
                            domEvent.stopPropagation();
                            if (key === 'edit') onEdit(item);
                            if (key === 'checkout') onCheckout(item);
                            if (key === 'delete') onDelete(item);
                            if (key === 'whatsapp' && item.phone) {
                              const digits = item.phone.replace(/\D/g, '');
                              const phone = digits.length <= 11 ? `55${digits}` : digits;
                              const text = state.config.waMsg
                                .replace('{cliente}', item.clientName.split(' ')[0])
                                .replace('{barbearia}', state.config.name)
                                .replace('{data}', formatDate(item.date))
                                .replace('{hora}', clock(item.start))
                                .replace('{servicos}', serviceNames);
                              window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
                            }
                          },
                        }}
                      >
                        <Button
                          className="agenda-appointment-actions"
                          type="text"
                          size="small"
                          disabled={actionItems.length === 0 || (!canEdit && !canBill && !item.phone)}
                          aria-label={`Ações do agendamento de ${item.clientName}`}
                          icon={<EllipsisOutlined />}
                          onClick={(event) => event.stopPropagation()}
                        />
                      </Dropdown>
                    </div>
                  );
                })}
              </div>
            ))}
            {date === today() && nowMinutes >= open && nowMinutes <= close && (
              <div className="agenda-now" style={{ top: (nowMinutes - open) * pixelsPerMinute }} />
            )}
          </div>
        </div>
      )}
    </>
  );
}

function CashPage({
  state,
  role,
  onCreate,
  onReverse,
  onPayDebt,
}: {
  state: BarberState;
  role: string;
  onCreate: () => void;
  onReverse: (sale: Sale) => void;
  onPayDebt: (debtId: string, amount: number, method: Exclude<PaymentMethod, 'fiado' | 'assinatura'>) => void;
}) {
  const [payingDebt, setPayingDebt] = useState<Debt | null>(null);
  const [paymentAmount, setPaymentAmount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<Exclude<PaymentMethod, 'fiado' | 'assinatura'>>('pix');
  const daySales = state.sales.filter((sale) => sale.date === today());
  const billedTotal = daySales.reduce((sum, sale) => sum + sale.total, 0);
  const receivedToday = daySales.reduce((sum, sale) => sum + (sale.pay === 'fiado' ? 0 : sale.paidTotal ?? sale.total), 0)
    + state.debts.reduce((sum, debt) => sum + debt.payments.filter((payment) => payment.date === today()).reduce((paid, payment) => paid + payment.amount, 0), 0);
  const dayCount = daySales.length;
  const openDebt = state.debts.reduce((sum, debt) => sum + debt.balance, 0);
  const openDebts = state.debts.filter((debt) => debt.balance > 0);
  const columns: TableProps<Sale>['columns'] = [
    { title: 'Horário', dataIndex: 'ts', render: (value: number) => new Date(value).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) },
    { title: 'Cliente', dataIndex: 'clientName', render: (value: string) => value || 'Avulso' },
    { title: 'Profissional', dataIndex: 'proId', render: (value: string) => state.pros.find((item) => item.id === value)?.name ?? '—' },
    { title: 'Itens', render: (_, sale) => sale.items.map((item) => `${item.name}${item.qty > 1 ? ` ×${item.qty}` : ''}`).join(' · ') },
    { title: 'Pagamento', dataIndex: 'pay', render: paymentLabel },
    { title: 'Faturado', dataIndex: 'total', align: 'right', render: money },
    { title: 'Recebido', align: 'right', render: (_, sale) => money(sale.paidTotal ?? (sale.pay === 'fiado' ? 0 : sale.total)) },
    ...(role === 'owner' ? [{ title: '', render: (_: unknown, sale: Sale) => <Button danger type="link" onClick={() => onReverse(sale)}>Estornar</Button> }] : []),
  ];
  const debtColumns: TableProps<Debt>['columns'] = [
    { title: 'Cliente', render: (_, debt) => state.clients.find((item) => item.id === debt.clientId)?.name ?? 'Cliente removido' },
    { title: 'Data', dataIndex: 'createdAt', render: formatDate },
    { title: 'Profissional', dataIndex: 'proId', render: (value: string) => state.pros.find((item) => item.id === value)?.name ?? '—' },
    { title: 'Valor original', dataIndex: 'amount', align: 'right', render: money },
    { title: 'Em aberto', dataIndex: 'balance', align: 'right', render: (value: number) => <Text type="danger">{money(value)}</Text> },
    ...(role === 'owner' ? [{ title: '', render: (_: unknown, debt: Debt) => <Button type="link" onClick={() => { setPayingDebt(debt); setPaymentAmount(debt.balance); }}>Registrar pagamento</Button> }] : []),
  ];
  return <>
    <PageHeading title="Caixa" subtitle={formatDate(today())} action={role === 'owner' ? <Button type="primary" icon={<PlusOutlined />} onClick={onCreate}>Registrar atendimento</Button> : undefined} />
    <Row gutter={[16, 16]} className="stat-row">
      <Col xs={12} md={6}><Card><Statistic title="Faturado hoje" value={billedTotal} precision={2} prefix="R$" /></Card></Col>
      <Col xs={12} md={6}><Card><Statistic title="Recebido hoje" value={receivedToday} precision={2} prefix="R$" /></Card></Col>
      <Col xs={12} md={6}><Card><Statistic title={role === 'owner' ? 'Fiado em aberto' : 'Meu fiado em aberto'} value={openDebt} precision={2} prefix="R$" /></Card></Col>
      <Col xs={12} md={6}><Card><Statistic title="Transações hoje" value={dayCount} /></Card></Col>
    </Row>
    <Card title="Recebimentos de hoje" style={{ marginBottom: 16 }}><Table rowKey="id" columns={columns} dataSource={daySales} pagination={{ pageSize: 8 }} scroll={{ x: 1000 }} locale={{ emptyText: 'Nenhum recebimento hoje.' }} /></Card>
    <Card title="Fiados em aberto"><Table rowKey="id" columns={debtColumns} dataSource={openDebts} pagination={{ pageSize: 8 }} scroll={{ x: 800 }} locale={{ emptyText: 'Nenhum saldo em aberto.' }} /></Card>
    {role === 'owner' && <Modal
      title="Registrar pagamento do fiado"
      open={!!payingDebt}
      onCancel={() => setPayingDebt(null)}
      onOk={() => {
        if (!payingDebt || paymentAmount <= 0 || paymentAmount > payingDebt.balance) return;
        onPayDebt(payingDebt.id, paymentAmount, paymentMethod);
        setPayingDebt(null);
      }}
      okText="Registrar pagamento"
      cancelText="Cancelar"
      okButtonProps={{ disabled: !payingDebt || paymentAmount <= 0 || paymentAmount > payingDebt.balance }}
    >
      {payingDebt && <>
        <Text>Saldo em aberto: <b>{money(payingDebt.balance)}</b></Text>
        <Form layout="vertical" style={{ marginTop: 16 }}>
          <Form.Item label="Valor recebido">
            <InputNumber min={0.01} max={payingDebt.balance} precision={2} value={paymentAmount} onChange={(value) => setPaymentAmount(Number(value ?? 0))} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item label="Forma de pagamento">
            <Select value={paymentMethod} onChange={setPaymentMethod} options={paymentMethods.filter((item) => item.value !== 'fiado' && item.value !== 'assinatura')} />
          </Form.Item>
        </Form>
      </>}
    </Modal>}
  </>;
}

function ClientsPage({
  state,
  query,
  categoryFilter,
  onCategoryFilter,
  canEdit,
  onSearch,
  onCreate,
  onEdit,
  onDelete,
}: {
  state: BarberState;
  query: string;
  categoryFilter: ClientCategoryFilter;
  onCategoryFilter: (value: ClientCategoryFilter) => void;
  canEdit: boolean;
  onSearch: (value: string) => void;
  onCreate: () => void;
  onEdit: (client: Client) => void;
  onDelete: (client: Client) => void;
}) {
  const stats = new Map<string, { visits: number; total: number; last: string }>();
  state.sales.forEach((sale) => {
    if (!sale.clientId) return;
    const item = stats.get(sale.clientId) ?? { visits: 0, total: 0, last: '' };
    item.total += sale.total;
    if (sale.items.some((saleItem) => saleItem.t !== 'plan')) {
      item.visits += 1;
      item.last = sale.date > item.last ? sale.date : item.last;
    }
    stats.set(sale.clientId, item);
  });
  const clientDebt = (clientId: string) => state.debts.filter((debt) => debt.clientId === clientId).reduce((sum, debt) => sum + debt.balance, 0);
  const activeSubscription = (clientId: string) => state.subscriptions
    .filter((item) => item.clientId === clientId && item.status === 'active' && item.startDate <= today() && item.paidThrough >= today())
    .sort((a, b) => b.startDate.localeCompare(a.startDate))[0];
  const matchesCategory = (customer: Client) => {
    const categories = clientCategoriesFor(customer);
    switch (categoryFilter) {
      case 'normal': return categories.length === 0;
      case 'vip': return categories.includes('vip');
      case 'subscriber': return categories.includes('subscriber');
      case 'debt': return categories.includes('debt');
      case 'new': return categories.includes('new');
      default: return true;
    }
  };
  const rows = state.clients.filter((item) =>
    matchesCategory(item) && (!query || `${item.name} ${item.phone}`.toLowerCase().includes(query.toLowerCase())),
  );
  const columns: TableProps<Client>['columns'] = [
    { title: 'Cliente', dataIndex: 'name', render: (name: string, customer) => canEdit ? <Button type="link" onClick={() => onEdit(customer)}>{name}</Button> : name },
    { title: 'Classificação', render: (_, customer) => <Space size={[0, 4]} wrap>
      <Tag>Cliente</Tag>
      {clientCategoriesFor(customer).map((category) => {
        const option = clientCategoryOptions.find((entry) => entry.value === category);
        return <Tag color={option?.color} key={category}>{option?.label ?? category}</Tag>;
      })}
    </Space> },
    { title: 'WhatsApp', dataIndex: 'phone', render: (value: string) => value || '—' },
    { title: 'Assinatura', render: (_, customer) => {
      const subscription = activeSubscription(customer.id);
      const plan = subscription ? state.plans.find((item) => item.id === subscription.planId) : undefined;
      return subscription && plan ? <Tag color="purple">{plan.name}</Tag> : '—';
    } },
    { title: 'Fiado em aberto', align: 'right', render: (_, customer) => clientDebt(customer.id) > 0 ? <Text type="danger">{money(clientDebt(customer.id))}</Text> : '—' },
    { title: 'Última visita', render: (_, customer) => formatDate(stats.get(customer.id)?.last ?? '') },
    { title: 'Visitas', align: 'right', render: (_, customer) => stats.get(customer.id)?.visits ?? 0 },
    { title: 'Gasto total', align: 'right', render: (_, customer) => money(stats.get(customer.id)?.total ?? 0) },
    { title: 'Pontos', align: 'right', dataIndex: 'points', render: (value: number) => `⭐ ${value ?? 0}` },
    ...(canEdit ? [{ title: '', render: (_: unknown, customer: Client) => <Button type="link" danger onClick={() => onDelete(customer)}>Excluir</Button> }] : []),
  ];
  return <>
    <PageHeading title="Clientes" subtitle={`${state.clients.length} cadastrados`} action={canEdit ? <Button type="primary" icon={<PlusOutlined />} onClick={onCreate}>Novo cliente</Button> : undefined} />
    <Card>
      <Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>
        As classificações são manuais e podem ser combinadas. Cliente é o rótulo padrão.
      </Text>
      <Space wrap style={{ width: '100%', marginBottom: 16 }}>
        <Input.Search allowClear placeholder="Buscar por nome ou telefone…" value={query} onChange={(event) => onSearch(event.target.value)} style={{ width: 'min(100%, 380px)' }} />
        <Select
          aria-label="Filtrar clientes por classificação"
          value={categoryFilter}
          onChange={onCategoryFilter}
          style={{ width: 180 }}
          options={[
            { value: 'all', label: 'Todas as classificações' },
            { value: 'normal', label: 'Cliente' },
            { value: 'vip', label: 'VIP' },
            { value: 'subscriber', label: 'Assinante' },
            { value: 'debt', label: 'Fiado' },
            { value: 'new', label: 'Novo (30 dias)' },
          ]}
        />
      </Space>
      <Table rowKey="id" columns={columns} dataSource={rows} scroll={{ x: 1050 }} pagination={{ pageSize: 10 }} locale={{ emptyText: 'Nenhum cliente encontrado.' }} />
    </Card>
  </>;
}

function ServicesPage({
  state,
  canEdit,
  onCreate,
  onEdit,
  onDelete,
}: {
  state: BarberState;
  canEdit: boolean;
  onCreate: () => void;
  onEdit: (service: Service) => void;
  onDelete: (service: Service) => void;
}) {
  const columns: TableProps<Service>['columns'] = [
    { title: 'Serviço', dataIndex: 'name', render: (value: string, service) => canEdit ? <Button type="link" onClick={() => onEdit(service)}>{value}</Button> : value },
    { title: 'Categoria', dataIndex: 'cat' },
    { title: 'Duração', dataIndex: 'dur', render: (value: number) => `${value} min` },
    { title: 'Preço', dataIndex: 'price', align: 'right', render: money },
    { title: 'Disponibilidade', dataIndex: 'active', render: (value: boolean) => <Tag color={value ? 'green' : 'default'}>{value ? 'Ativo' : 'Inativo'}</Tag> },
    ...(canEdit ? [{ title: '', render: (_: unknown, service: Service) => <Button danger type="link" onClick={() => onDelete(service)}>Excluir</Button> }] : []),
  ];
  return <>
    <PageHeading title="Serviços" subtitle="Tabela de preços e durações" action={canEdit ? <Button type="primary" icon={<PlusOutlined />} onClick={onCreate}>Novo serviço</Button> : undefined} />
    <Card><Table rowKey="id" columns={columns} dataSource={state.services} pagination={false} scroll={{ x: 800 }} locale={{ emptyText: 'Cadastre o primeiro serviço.' }} /></Card>
  </>;
}

function TeamPage({ state, canManage, onCreate, onEdit, onArchive }: { state: BarberState; canManage: boolean; onCreate: () => void; onEdit: (person: Professional) => void; onArchive: (person: Professional) => void }) {
  return <>
    <PageHeading title="Equipe" subtitle="Profissionais, comissões e resultados" action={canManage ? <Button type="primary" icon={<PlusOutlined />} onClick={onCreate}>Profissional</Button> : undefined} />
    <Row gutter={[16, 16]}>
      {state.pros.filter((person) => !person.archived).map((person) => {
        const sales = state.sales.filter((sale) => sale.proId === person.id);
        const revenue = sales.reduce((sum, sale) => sum + sale.total, 0);
        const commission = sales.reduce((sum, sale) => sum + sale.items.reduce((subtotal, item) => subtotal + item.c, 0), 0);
        return <Col xs={24} md={12} xl={8} key={person.id}>
          <Card className="team-card" onClick={() => { if (canManage) onEdit(person); }}>
            <Space><Avatar style={{ background: person.color, color: '#16110c' }}>{person.name.slice(0, 1)}</Avatar><div><Title level={4}>{person.name}</Title><Tag color={person.active ? 'green' : 'default'}>{person.active ? 'Ativo' : 'Inativo'}</Tag></div></Space>
            <Descriptions column={1} size="small" className="team-stats">
              <Descriptions.Item label="Comissão serviços / produtos">{person.comS}% / {person.comP}%</Descriptions.Item>
              <Descriptions.Item label="Atendimentos">{sales.length}</Descriptions.Item>
              <Descriptions.Item label="Faturamento">{money(revenue)}</Descriptions.Item>
              <Descriptions.Item label="Comissão a pagar">{money(commission)}</Descriptions.Item>
            </Descriptions>
            {canManage && !person.active && <Button danger onClick={(event) => { event.stopPropagation(); onArchive(person); }}>Arquivar profissional</Button>}
          </Card>
        </Col>;
      })}
    </Row>
  </>;
}

function SubscriptionsPage({
  state,
  canManage,
  onCreatePlan,
  onEditPlan,
  onDeletePlan,
  onCancelSubscription,
  onSubscribe,
}: {
  state: BarberState;
  canManage: boolean;
  onCreatePlan: () => void;
  onEditPlan: (plan: SubscriptionPlan) => void;
  onDeletePlan: (plan: SubscriptionPlan) => void;
  onCancelSubscription: (subscription: ClientSubscription) => void;
  onSubscribe: (input: { clientId: string; planId: string; pay: Exclude<PaymentMethod, 'fiado' | 'assinatura'> }) => void;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [form] = Form.useForm();
  const plans = state.plans.filter((item) => item.active);
  const subscriptionColumns: TableProps<ClientSubscription>['columns'] = [
    { title: 'Cliente', dataIndex: 'clientId', render: (id: string) => state.clients.find((item) => item.id === id)?.name ?? 'Cliente removido' },
    { title: 'Plano', dataIndex: 'planId', render: (id: string) => state.plans.find((item) => item.id === id)?.name ?? 'Plano removido' },
    { title: 'Início', dataIndex: 'startDate', render: formatDate },
    { title: 'Válido até', dataIndex: 'paidThrough', render: formatDate },
    { title: 'Créditos disponíveis', render: (_, subscription) => {
      const credit = availableSubscriptionCredit(state, subscription.clientId, today());
      return credit?.subscription.id === subscription.id ? `${credit.remaining} de ${credit.plan.creditsPerMonth} neste mês` : '—';
    } },
    { title: 'Status', dataIndex: 'status', render: (status: string, subscription) => {
      const active = status === 'active' && subscription.paidThrough >= today();
      return <Tag color={active ? 'purple' : 'default'}>{active ? 'Ativa' : status === 'cancelled' ? 'Cancelada' : 'Expirada'}</Tag>;
    } },
    ...(canManage ? [{
      title: '',
      render: (_: unknown, subscription: ClientSubscription) => subscription.status === 'active' && subscription.paidThrough >= today()
        ? <Button type="link" danger onClick={() => onCancelSubscription(subscription)}>Cancelar</Button>
        : null,
    }] : []),
  ];
  return <>
    <PageHeading
      title="Assinaturas"
      subtitle="Planos pré-pagos com créditos mensais para serviços selecionados"
      action={<Space wrap>
        {canManage && <Button icon={<PlusOutlined />} onClick={onCreatePlan}>Criar plano</Button>}
        {canManage && <Button type="primary" icon={<PlusOutlined />} disabled={!plans.length || !state.clients.length} onClick={() => { form.resetFields(); setModalOpen(true); }}>Nova assinatura / renovação</Button>}
      </Space>}
    />
    <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
      {state.plans.map((plan) => (
        <Col xs={24} md={12} xl={8} key={plan.id}>
          <Card
            title={<Space><StarFilled style={{ color: '#c084fc' }} />{plan.name}{!plan.active && <Tag>Inativo</Tag>}</Space>}
            extra={canManage && <Dropdown menu={{ items: [
              { key: 'edit', label: 'Editar' },
              { key: 'disable', label: 'Desativar plano', danger: true, disabled: !plan.active },
            ], onClick: ({ key }) => key === 'edit' ? onEditPlan(plan) : onDeletePlan(plan) }}><Button type="text" icon={<EllipsisOutlined />} /></Dropdown>}
          >
            <Space direction="vertical">
              <Text strong>{money(plan.price)} / {plan.cycleMonths} {plan.cycleMonths === 1 ? 'mês' : 'meses'}</Text>
              <Text>{plan.creditsPerMonth} crédito(s) por mês</Text>
              <Text type="secondary">Inclui: {plan.serviceIds.map((id) => state.services.find((item) => item.id === id)?.name).filter(Boolean).join(', ') || 'Nenhum serviço selecionado'}</Text>
            </Space>
          </Card>
        </Col>
      ))}
      {!state.plans.length && <Col span={24}><EmptyState text="Ainda não há planos. Cadastre um plano para começar a oferecer assinaturas." /></Col>}
    </Row>
    <Card title="Assinaturas de clientes">
      <Table rowKey="id" columns={subscriptionColumns} dataSource={state.subscriptions} pagination={{ pageSize: 8 }} scroll={{ x: 800 }} locale={{ emptyText: 'Nenhuma assinatura registrada.' }} />
    </Card>
    {canManage && <Modal
      title="Registrar assinatura ou renovação"
      open={modalOpen}
      onCancel={() => setModalOpen(false)}
      onOk={async () => {
        const values = await form.validateFields();
        onSubscribe(values as { clientId: string; planId: string; pay: Exclude<PaymentMethod, 'fiado' | 'assinatura'> });
        setModalOpen(false);
      }}
      okText="Registrar pagamento"
      cancelText="Cancelar"
    >
      <Form form={form} layout="vertical" initialValues={{ pay: 'pix' }}>
        <Form.Item name="clientId" label="Cliente" rules={[{ required: true }]}>
          <Select showSearch optionFilterProp="label" options={state.clients.map((item) => ({ value: item.id, label: item.name }))} />
        </Form.Item>
        <Form.Item name="planId" label="Plano" rules={[{ required: true }]}>
          <Select options={plans.map((item) => ({ value: item.id, label: `${item.name} · ${money(item.price)} / ${item.cycleMonths} mês(es)` }))} />
        </Form.Item>
        <Form.Item name="pay" label="Pagamento recebido" rules={[{ required: true }]}>
          <Select options={paymentMethods.filter((item) => item.value !== 'fiado' && item.value !== 'assinatura')} />
        </Form.Item>
        <Alert type="info" showIcon title="O pagamento e a renovação serão registrados manualmente no Caixa. Créditos não usados expiram no fim de cada mês." />
      </Form>
    </Modal>}
  </>;
}

function InventoryPage({
  state,
  canEdit,
  onCreate,
  onEdit,
  onAdjust,
}: {
  state: BarberState;
  canEdit: boolean;
  onCreate: () => void;
  onEdit: (product: Product) => void;
  onAdjust: (product: Product, amount: number) => void;
}) {
  const columns: TableProps<Product>['columns'] = [
    { title: 'Produto', dataIndex: 'name', render: (value: string, product) => canEdit ? <Button type="link" onClick={() => onEdit(product)}>{value}</Button> : value },
    { title: 'Custo', dataIndex: 'cost', render: money },
    { title: 'Venda', dataIndex: 'price', render: money },
    { title: 'Margem', render: (_, item) => item.price ? `${Math.round((item.price - item.cost) / item.price * 100)}%` : '—' },
    { title: 'Estoque', render: (_, item) => <Space><Tag color={item.qty <= item.min ? 'red' : 'green'}>{item.qty}</Tag><Text type="secondary">mín. {item.min}</Text></Space> },
    ...(canEdit ? [{ title: 'Ajustar', render: (_: unknown, item: Product) => <Space size={2}><Button size="small" onClick={() => onAdjust(item, -1)}>−</Button><Button size="small" onClick={() => onAdjust(item, 1)}>+1</Button><Button size="small" onClick={() => onAdjust(item, 10)}>+10</Button></Space> }] : []),
  ];
  return <>
    <PageHeading title="Estoque" subtitle="Produtos para venda e consumo" action={canEdit ? <Button type="primary" icon={<PlusOutlined />} onClick={onCreate}>Produto</Button> : undefined} />
    <Card><Table rowKey="id" columns={columns} dataSource={state.products} pagination={false} scroll={{ x: 700 }} locale={{ emptyText: 'Nenhum produto cadastrado.' }} /></Card>
  </>;
}

function FinancePage({
  state,
  role,
  canEdit,
  startDate,
  endDate,
  onPeriodChange,
  onCheckout,
  onAdd,
  onDelete,
}: {
  state: BarberState;
  role: string;
  canEdit: boolean;
  startDate: string;
  endDate: string;
  onPeriodChange: (start: string, end: string) => void;
  onCheckout: (appointment: Appointment) => void;
  onAdd: () => void;
  onDelete: (expense: Expense) => void;
}) {
  const endToday = dayjs();
  const previousMonth = endToday.subtract(1, 'month');
  const rangePresets = [
    { label: 'Hoje', value: [endToday, endToday] as [dayjs.Dayjs, dayjs.Dayjs] },
    { label: 'Últimos 7 dias', value: [endToday.subtract(6, 'day'), endToday] as [dayjs.Dayjs, dayjs.Dayjs] },
    { label: 'Últimos 30 dias', value: [endToday.subtract(29, 'day'), endToday] as [dayjs.Dayjs, dayjs.Dayjs] },
    { label: 'Últimos 90 dias', value: [endToday.subtract(89, 'day'), endToday] as [dayjs.Dayjs, dayjs.Dayjs] },
    { label: 'Este mês', value: [endToday.startOf('month'), endToday] as [dayjs.Dayjs, dayjs.Dayjs] },
    { label: 'Mês passado', value: [previousMonth.startOf('month'), previousMonth.endOf('month')] as [dayjs.Dayjs, dayjs.Dayjs] },
  ];
  const sales = state.sales.filter((sale) => sale.date >= startDate && sale.date <= endDate);
  const sharedSales = role !== 'owner' && state.sharedSalesSummary
    ? state.sharedSalesSummary.filter((sale) => sale.date >= startDate && sale.date <= endDate)
    : null;
  const sharedExpenses = role !== 'owner' && state.sharedFinanceSummary
    ? state.sharedFinanceSummary.filter((expense) => expense.date >= startDate && expense.date <= endDate)
    : null;
  const expenses = state.expenses.filter((expense) => expense.date >= startDate && expense.date <= endDate);
  const unbilledAppointments = role === 'owner'
    ? state.appts.filter((appointment) =>
        appointment.date >= startDate &&
        appointment.date <= endDate &&
        appointment.status === 'concluido' &&
        !appointment.saleId &&
        appointment.services.length > 0,
      )
    : [];
  const unbilledAppointmentColumns: TableProps<Appointment>['columns'] = [
    { title: 'Data', dataIndex: 'date', render: formatDate },
    { title: 'Cliente', dataIndex: 'clientName' },
    { title: 'Profissional', dataIndex: 'proId', render: (id: string) => state.pros.find((professional) => professional.id === id)?.name ?? '—' },
    { title: 'Serviços', render: (_, appointment) => appointment.services.map((id) => state.services.find((service) => service.id === id)?.name ?? 'Serviço removido').join(', ') },
    { title: '', render: (_: unknown, appointment: Appointment) => <Button size="small" type="primary" onClick={() => onCheckout(appointment)}>Faturar</Button> },
  ];
  const revenue = sharedSales
    ? sharedSales.reduce((sum, sale) => sum + sale.total, 0)
    : sales.reduce((sum, sale) => sum + sale.total, 0);
  const costs = sharedSales
    ? sharedSales.reduce((sum, sale) => sum + sale.cost, 0)
    : sales.reduce((sum, sale) => sum + sale.items.reduce((subtotal, item) => subtotal + item.cost, 0), 0);
  const commission = sales.reduce((sum, sale) => sum + sale.items.reduce((subtotal, item) => subtotal + item.c, 0), 0);
  const professionalFinance = new Map<string, ProfessionalFinanceRow>(
    state.pros.map((professional) => [professional.id, {
      id: professional.id,
      name: professional.name,
      sales: 0,
      revenue: 0,
      serviceCommission: 0,
      productCommission: 0,
    }]),
  );
  sales.forEach((sale) => {
    const commissionableItems = sale.items.filter((item) => item.t !== 'plan');
    if (!commissionableItems.length) return;
    const id = sale.proId || 'unknown';
    const row = professionalFinance.get(id) ?? {
      id,
      name: id === 'unknown' ? 'Sem profissional cadastrado' : 'Profissional removido',
      sales: 0,
      revenue: 0,
      serviceCommission: 0,
      productCommission: 0,
    };
    row.sales += 1;
    row.revenue += sale.total;
    commissionableItems.forEach((item) => {
      if (item.t === 's') row.serviceCommission += item.c;
      if (item.t === 'p') row.productCommission += item.c;
    });
    professionalFinance.set(id, row);
  });
  const professionalFinanceRows = [...professionalFinance.values()]
    .sort((a, b) => (b.serviceCommission + b.productCommission) - (a.serviceCommission + a.productCommission) || b.revenue - a.revenue);
  const professionalFinanceColumns: TableProps<ProfessionalFinanceRow>['columns'] = [
    { title: 'Funcionário', dataIndex: 'name' },
    { title: 'Vendas', dataIndex: 'sales', align: 'right' },
    { title: 'Faturamento', dataIndex: 'revenue', align: 'right', render: money },
    { title: 'Comissão serviços', dataIndex: 'serviceCommission', align: 'right', render: money },
    { title: 'Comissão produtos', dataIndex: 'productCommission', align: 'right', render: money },
    {
      title: 'Comissão a pagar',
      align: 'right',
      render: (_, row) => <Text strong>{money(row.serviceCommission + row.productCommission)}</Text>,
    },
  ];
  const received = sharedSales
    ? sharedSales.reduce((sum, sale) => sum + sale.received, 0)
    : sales.reduce((sum, sale) => sum + (sale.pay === 'fiado' ? 0 : sale.paidTotal ?? sale.total), 0)
      + state.debts.reduce((sum, debt) => sum + debt.payments.filter((payment) => payment.date >= startDate && payment.date <= endDate).reduce((paid, payment) => paid + payment.amount, 0), 0);
  const expenseTotal = sharedExpenses
    ? sharedExpenses.reduce((sum, expense) => sum + expense.total, 0)
    : expenses.reduce((sum, expense) => sum + expense.val, 0);
  const estimatedResult = sharedSales
    ? revenue - costs - expenseTotal
    : revenue - costs - commission - expenseTotal;
  const columns: TableProps<Expense>['columns'] = [
    { title: 'Data', dataIndex: 'date', render: formatDate },
    { title: 'Descrição', dataIndex: 'desc' },
    { title: 'Categoria', dataIndex: 'cat' },
    { title: 'Valor', dataIndex: 'val', align: 'right', render: money },
    ...(canEdit ? [{ title: '', render: (_: unknown, expense: Expense) => <Button danger type="link" onClick={() => onDelete(expense)}>Excluir</Button> }] : []),
  ];
  return <>
    <PageHeading
      title="Financeiro"
      subtitle={`${formatDate(startDate)} a ${formatDate(endDate)}`}
      action={(
        <div className="finance-period-filter">
          <DatePicker.RangePicker
            className="finance-period-desktop"
            value={[dayjs(startDate), dayjs(endDate)]}
            format="DD/MM/YYYY"
            presets={rangePresets}
            allowClear={false}
            disabledDate={(current) => current.isAfter(endToday, 'day')}
            placeholder={['Data inicial', 'Data final']}
            onChange={(dates) => {
              if (dates?.[0] && dates[1]) {
                onPeriodChange(dates[0].format('YYYY-MM-DD'), dates[1].format('YYYY-MM-DD'));
              }
            }}
            style={{ width: '100%' }}
          />
          <div className="finance-period-mobile">
            <label>
              <span>De</span>
              <Input
                type="date"
                aria-label="Data inicial"
                value={startDate}
                max={endDate}
                onChange={(event) => {
                  if (event.target.value) onPeriodChange(event.target.value, endDate);
                }}
              />
            </label>
            <label>
              <span>Até</span>
              <Input
                type="date"
                aria-label="Data final"
                value={endDate}
                min={startDate}
                max={endToday.format('YYYY-MM-DD')}
                onChange={(event) => {
                  if (event.target.value) onPeriodChange(startDate, event.target.value);
                }}
              />
            </label>
          </div>
        </div>
      )}
    />
    <Row gutter={[16, 16]} className="stat-row">
      <Col xs={12} xl={4}><Card><Statistic title="Faturamento" value={revenue} precision={2} prefix="R$" /></Card></Col>
      <Col xs={12} xl={4}><Card><Statistic title="Recebido" value={received} precision={2} prefix="R$" /></Card></Col>
      <Col xs={12} xl={4}><Card><Statistic title={role === 'owner' ? 'Comissões' : 'Minha comissão'} value={commission} precision={2} prefix="R$" /></Card></Col>
      <Col xs={12} xl={4}><Card><Statistic title="Despesas" value={expenseTotal} precision={2} prefix="R$" /></Card></Col>
      <Col xs={12} xl={4}><Card><Statistic title={sharedSales ? 'Margem antes das comissões' : 'Resultado estimado'} value={estimatedResult} precision={2} prefix="R$" valueStyle={{ color: estimatedResult >= 0 ? '#7fb069' : '#d9534f' }} /></Card></Col>
    </Row>
    {role === 'owner' && unbilledAppointments.length > 0 && <Card title={`Atendimentos concluídos sem faturamento (${unbilledAppointments.length})`} className="section-card">
      <Alert
        type="warning"
        showIcon
        title="Marcar um atendimento como concluído não registra uma venda."
        description="Confira os serviços e use Faturar para registrar o atendimento no Caixa e incluí-lo nos totais financeiros."
        style={{ marginBottom: 16 }}
      />
      <Table
        rowKey="id"
        columns={unbilledAppointmentColumns}
        dataSource={unbilledAppointments}
        pagination={{ pageSize: 5 }}
        scroll={{ x: 650 }}
        locale={{ emptyText: 'Não há atendimentos pendentes de faturamento neste período.' }}
      />
    </Card>}
    {role === 'owner' && <Card title="Faturamento e comissão por funcionário" className="section-card">
      <Text type="secondary">
        Valores do período selecionado. Comissões vêm dos itens vendidos; vendas de planos de assinatura não são atribuídas a um funcionário. Este relatório calcula o valor, mas não registra pagamentos efetuados.
      </Text>
      <Table
        rowKey="id"
        columns={professionalFinanceColumns}
        dataSource={professionalFinanceRows}
        pagination={false}
        scroll={{ x: 850 }}
        style={{ marginTop: 16 }}
        locale={{ emptyText: 'Nenhuma venda comissionável neste período.' }}
      />
    </Card>}
    <Card title="Recebido por forma de pagamento" className="section-card">
      {paymentMethods.map((method) => {
        const total = sharedSales
          ? sharedSales.filter((sale) => sale.pay === method.value).reduce((sum, sale) => sum + sale.received, 0)
          : sales.filter((sale) => sale.pay === method.value).reduce((sum, sale) => sum + (sale.pay === 'fiado' ? 0 : sale.paidTotal ?? sale.total), 0)
            + state.debts.reduce((sum, debt) => sum + debt.payments.filter((payment) => payment.date >= startDate && payment.date <= endDate && payment.method === method.value).reduce((paid, payment) => paid + payment.amount, 0), 0);
        return <div className="payment-line" key={method.value}><Text>{method.label}</Text><Progress percent={received ? Math.round(total / received * 100) : 0} format={() => money(total)} /></div>;
      })}
    </Card>
    {(role === 'owner' || canEdit) && <Card title="Despesas" extra={canEdit ? <Button type="primary" icon={<PlusOutlined />} onClick={onAdd}>Nova despesa</Button> : undefined}><Table rowKey="id" columns={columns} dataSource={[...expenses].sort((a, b) => b.date.localeCompare(a.date))} pagination={{ pageSize: 6 }} locale={{ emptyText: 'Nenhuma despesa neste período.' }} /></Card>}
    {role !== 'owner' && !canEdit && <Card title="Despesas agregadas"><Text type="secondary">Os lançamentos individuais não estão visíveis para este acesso.</Text></Card>}
  </>;
}

function SelfBookingPage({ state, onBook, canBook }: { state: BarberState; onBook: () => void; canBook: boolean }) {
  return <>
    <PageHeading title="Autoagenda" subtitle="Reserve um horário sem acessar os dados internos da equipe." />
    <Card className="booking-card">
      <Avatar size={72} style={{ background: '#c9974a', color: '#1b130c', fontSize: 30 }}>{state.config.emoji || '✂'}</Avatar>
      <Title level={2}>{state.config.name}</Title>
      <Text type="secondary">{state.config.tagline}</Text>
      <Divider />
      <Text>Escolha os serviços, o profissional e um horário disponível para criar um agendamento pendente.</Text>
      {canBook && <Button type="primary" size="large" icon={<CalendarOutlined />} onClick={onBook}>Agendar horário</Button>}
    </Card>
  </>;
}

function SettingsPage({
  state,
  role,
  syncStatus,
  legacyAvailable,
  onConfig,
  onExport,
  onImport,
  onImportLegacy,
  onReset,
  onRetry,
  onReload,
  onExportBackup,
}: {
  state: BarberState;
  role: string;
  syncStatus: string;
  legacyAvailable: boolean;
  onConfig: (values: Record<string, unknown>) => void;
  onExport: () => void;
  onImport: (file: File) => Promise<boolean>;
  onImportLegacy: () => void;
  onReset: () => Promise<boolean>;
  onRetry: () => void;
  onReload: () => void;
  onExportBackup: () => void;
}) {
  const [form] = Form.useForm();
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [resetPhrase, setResetPhrase] = useState('');
  const [resetting, setResetting] = useState(false);
  useEffect(() => form.setFieldsValue({ ...state.config, closed: state.config.closed }), [form, state.config]);
  const saveConfig = (values: Record<string, unknown>) => {
    const closed = values.closed as number[] | undefined;
    onConfig({ ...values, closed: closed ?? [] });
  };
  const confirmReset = async () => {
    setResetting(true);
    try {
      if (await onReset()) {
        setResetConfirmOpen(false);
        setResetPhrase('');
      }
    } finally {
      setResetting(false);
    }
  };
  const uploadLogo = async (file: File) => {
    const image = new Image();
    const source = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Imagem inválida.'));
      reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
      reader.readAsDataURL(file);
    });
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('Arquivo de imagem inválido.'));
      image.src = source;
    });
    const scale = Math.min(1, 400 / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = image.width * scale;
    canvas.height = image.height * scale;
    canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
    form.setFieldValue('logo', canvas.toDataURL('image/webp', 0.85));
    form.submit();
  };
  const roleOwner = role === 'owner';
  return <>
    <Modal
      title="Apagar os dados e reiniciar a equipe?"
      open={resetConfirmOpen}
      onCancel={() => {
        if (resetting) return;
        setResetConfirmOpen(false);
        setResetPhrase('');
      }}
      onOk={() => void confirmReset()}
      okText="Apagar e reiniciar"
      okButtonProps={{ danger: true, disabled: resetPhrase !== 'APAGAR', loading: resetting }}
      cancelText="Cancelar"
      closable={!resetting}
      maskClosable={!resetting}
    >
      <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        <Alert
          type="error"
          showIcon
          message="Esta ação é permanente."
          description="Serão excluídos os logins de todos os funcionários, seus vínculos, todos os profissionais, clientes, vendas, agenda, serviços, estoque, assinaturas, fiados e despesas. A conta da gerente, a barbearia e suas configurações serão mantidas. Baixe um backup antes de continuar."
        />
        <Button icon={<FileTextOutlined />} onClick={onExport}>Baixar backup JSON</Button>
        <Form.Item label="Digite APAGAR para confirmar" style={{ marginBottom: 0 }}>
          <Input value={resetPhrase} onChange={(event) => setResetPhrase(event.target.value)} autoComplete="off" />
        </Form.Item>
      </Space>
    </Modal>
    <PageHeading title="Ajustes" subtitle="Identidade, funcionamento, equipe e backups" />
    <div className="settings-page">
    <Row gutter={[16, 16]} align="top">
      <Col xs={24} xl={12}><Card title="Sincronização">
        <Space direction="vertical"><Text>{syncStatus || 'Sincronizado'}</Text><Text type="secondary">A nuvem usa revisão otimista: uma edição concorrente é bloqueada para evitar sobrescrita.</Text>{syncStatus.includes('Conflito') ? <Space wrap><Button onClick={onExportBackup}>Baixar backup local</Button><Button onClick={onReload}>Atualizar dados</Button></Space> : <Button onClick={onRetry}>Tentar sincronizar novamente</Button>}</Space>
      </Card></Col>
      <Col span={24}>
        <Card title="Identidade e funcionamento" className="settings-identity-card">
          {!roleOwner && <Alert type="info" showIcon title="Estes ajustes são gerenciados pela gerente da barbearia." style={{ marginBottom: 16 }} />}
          <Form className="settings-identity-form" form={form} layout="vertical" disabled={!roleOwner} onFinish={saveConfig} onValuesChange={(changed) => {
            if ('theme' in changed) form.setFieldValue('accent', '');
          }}>
            <Row gutter={16}>
              <Col xs={24} md={12}><Form.Item name="name" label="Nome da barbearia" rules={[{ required: true }]}><Input maxLength={120} /></Form.Item></Col>
              <Col xs={24} md={12}><Form.Item name="tagline" label="Slogan"><Input /></Form.Item></Col>
              <Col xs={24} md={6}><Form.Item name="emoji" label="Emoji"><Input maxLength={4} /></Form.Item></Col>
              <Col xs={24} md={6}><Form.Item label="Logo (imagem redimensionada)"><div className="settings-logo-actions"><Upload accept="image/*" showUploadList={false} beforeUpload={(file) => { void uploadLogo(file); return false; }}><Button>Escolher logo</Button></Upload>{state.config.logo && <Button onClick={() => { form.setFieldValue('logo', ''); form.submit(); }}>Remover</Button>}</div></Form.Item><Form.Item name="logo" hidden><Input /></Form.Item></Col>
              <Col xs={24} md={6}><Form.Item name="open" label="Abre às"><Input type="time" /></Form.Item></Col>
              <Col xs={24} md={6}><Form.Item name="close" label="Fecha às"><Input type="time" /></Form.Item></Col>
              <Col xs={24} md={8}><Form.Item name="slot" label="Intervalo de agenda (min)"><Select options={[10, 15, 20, 30, 45, 60].map((value) => ({ value, label: `${value} min` }))} /></Form.Item></Col>
              <Col xs={24} md={16}><Form.Item name="closed" label="Dias fechados"><Checkbox.Group options={weekDays.map((label, value) => ({ label, value }))} /></Form.Item></Col>
              <Col xs={24} md={8}><Form.Item name="theme" label="Tema"><Select options={[
                { value: 'tijolo', label: 'Tijolinho AR' },
                { value: 'classica', label: 'Couro & Latão' },
                { value: 'noir', label: 'Noir' },
                { value: 'navalha', label: 'Navalha' },
                { value: 'floresta', label: 'Floresta' },
                { value: 'marinho', label: 'Marinho' },
                { value: 'papel', label: 'Papel Kraft' },
              ]} /></Form.Item></Col>
              <Col xs={12} md={4}><Form.Item name="accent" label="Cor de destaque"><Input type="color" /></Form.Item></Col>
              <Col xs={12} md={4}><Form.Item name="radius" label="Cantos (px)"><InputNumber min={0} max={18} style={{ width: '100%' }} /></Form.Item></Col>
              <Col xs={24} md={8}><Form.Item name="font" label="Fonte dos títulos"><Select options={[
                { value: 'playfair', label: 'Playfair Display' },
                { value: 'bebas', label: 'Bebas Neue' },
                { value: 'rye', label: 'Rye' },
                { value: 'oswald', label: 'Oswald' },
              ]} /></Form.Item></Col>
              <Col xs={24} md={8}><Form.Item name="ptsEvery" label="1 ponto a cada (R$)"><InputNumber min={1} style={{ width: '100%' }} /></Form.Item></Col>
              <Col xs={24} md={8}><Form.Item name="ptsGoal" label="Pontos para resgate"><InputNumber min={1} style={{ width: '100%' }} /></Form.Item></Col>
              <Col xs={24} md={8}><Form.Item name="rewardValue" label="Valor de resgate (R$)"><InputNumber min={0} style={{ width: '100%' }} /></Form.Item></Col>
              <Col span={24}><Form.Item name="waMsg" label="Mensagem para WhatsApp"><Input.TextArea rows={3} /></Form.Item><Text type="secondary">{'{cliente} {barbearia} {data} {hora} {servicos}'}</Text></Col>
            </Row>
            {roleOwner && <Button type="primary" htmlType="submit">Salvar ajustes</Button>}
          </Form>
        </Card>
      </Col>
      <Col span={24}><Card title="Dados e backups">
        <Space wrap>
          <Button icon={<FileTextOutlined />} onClick={onExport}>Baixar backup JSON</Button>
          {roleOwner && <Upload accept=".json,application/json" showUploadList={false} beforeUpload={(file) => { void onImport(file); return false; }}><Button>Restaurar backup</Button></Upload>}
          {roleOwner && legacyAvailable && <Button onClick={onImportLegacy}>Importar cache legado deste navegador</Button>}
          {roleOwner && <Button danger onClick={() => setResetConfirmOpen(true)}>Apagar dados e reiniciar equipe</Button>}
        </Space>
      </Card></Col>
    </Row>
    </div>
  </>;
}

function CheckoutModal({
  state,
  appointment,
  onClose,
  onFinish,
}: {
  state: BarberState;
  appointment?: Appointment;
  onClose: () => void;
  onFinish: (sale: Sale) => void;
}) {
  const [form] = Form.useForm();
  const [lines, setLines] = useState<{ type: 's' | 'p'; id: string; qty: number }[]>(
    () => appointment ? appointment.services.map((id) => ({ type: 's', id, qty: 1 })) : [],
  );
  const [clientName, setClientName] = useState(appointment?.clientName ?? '');
  const [clientId, setClientId] = useState<string | null>(appointment?.clientId ?? null);
  const [date, setDate] = useState(appointment?.date ?? today());
  const [proId, setProId] = useState(appointment?.proId ?? state.pros.find((person) => person.active)?.id ?? '');
  const [discount, setDiscount] = useState(0);
  const [redeem, setRedeem] = useState(false);
  const [pay, setPay] = useState<PaymentMethod>('pix');
  const [creditServiceId, setCreditServiceId] = useState('');
  const customer = state.clients.find((item) => item.id === clientId);
  const subscriptionCredit = availableSubscriptionCredit(state, clientId, date);
  const eligibleCreditServices = appointment && subscriptionCredit
    ? appointment.services.filter((id) =>
        subscriptionCredit.plan.serviceIds.includes(id) &&
        lines.some((line) => line.type === 's' && line.id === id),
      )
    : [];
  const selectedCreditServiceId = eligibleCreditServices.includes(creditServiceId) ? creditServiceId : '';
  const subtotal = lines.reduce((sum, line) => {
    const item = line.type === 's' ? state.services.find((service) => service.id === line.id) : state.products.find((product) => product.id === line.id);
    return sum + (item?.price ?? 0) * line.qty;
  }, 0);
  const creditCoveredPrice = selectedCreditServiceId
    ? (state.services.find((item) => item.id === selectedCreditServiceId)?.price ?? 0)
    : 0;
  const billableSubtotal = Math.max(0, subtotal - creditCoveredPrice);
  const finalDiscount = Math.min(billableSubtotal, discount + (redeem ? state.config.rewardValue : 0));
  const totalDue = billableSubtotal - finalDiscount;
  const missingServices = lines.some((line) => line.type === 's' && !state.services.some((service) => service.id === line.id));
  const addLine = (id: string) => setLines((current) => {
    const type = state.services.some((item) => item.id === id) ? 's' : 'p';
    const line = current.find((item) => item.id === id && item.type === type);
    return line
      ? current.map((item) => item === line ? { ...item, qty: item.qty + 1 } : item)
      : [...current, { type, id, qty: 1 }];
  });
  const finish = () => {
    if (!lines.length) return;
    if (lines.some((line) => line.type === 'p' && (state.products.find((item) => item.id === line.id)?.qty ?? 0) < line.qty)) {
      return;
    }
    onFinish(makeSale(state, {
      date,
      proId,
      clientId,
      clientName,
      lines,
      discount,
      redeem,
      pay: selectedCreditServiceId && totalDue === 0 ? 'assinatura' : pay,
      apptId: appointment?.id ?? null,
      ...(selectedCreditServiceId && subscriptionCredit
        ? { subscriptionId: subscriptionCredit.subscription.id, subscriptionCreditServiceId: selectedCreditServiceId }
        : {}),
    }));
  };
  return (
    <Modal
      title="Comanda"
      className="checkout-modal"
      open
      onCancel={onClose}
      onOk={finish}
      okText="Finalizar comanda"
      cancelText="Cancelar"
      width={760}
      okButtonProps={{ disabled: !lines.length || missingServices || (pay === 'fiado' && !clientId) }}
    >
      <Form form={form} layout="vertical">
        <Row gutter={12}>
          <Col xs={24} md={12}><Form.Item label="Cliente"><Select showSearch allowClear value={clientId ?? undefined} placeholder="Avulso" optionFilterProp="label" options={state.clients.map((item) => ({ value: item.id, label: item.name }))} onChange={(id, option) => { setClientId(id ?? null); setClientName(id ? String((option as { label: string }).label) : ''); if (!id) setRedeem(false); }} /></Form.Item></Col>
          <Col xs={24} md={6}><Form.Item label="Profissional"><Select value={proId} options={state.pros.map((item) => ({ value: item.id, label: item.name }))} onChange={setProId} /></Form.Item></Col>
          <Col xs={24} md={6}><Form.Item label="Data"><Input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></Form.Item></Col>
        </Row>
        {appointment?.notes && <div className="checkout-appointment-notes"><Text strong>Observação do agendamento</Text><div>{appointment.notes}</div></div>}
        {missingServices && <Alert type="error" showIcon title="Um serviço do agendamento não foi encontrado. Corrija a comanda antes de faturar." />}
        <Text strong>Adicionar serviços</Text>
        <div className="choice-list">{state.services.filter((item) => item.active).map((item) => <Button key={item.id} onClick={() => addLine(item.id)}>{item.name} · {money(item.price)}</Button>)}</div>
        <Form.Item label="Adicionar produto" style={{ marginTop: 14 }}><Select placeholder="Escolher produto…" value={undefined} options={state.products.filter((item) => item.qty > 0).map((item) => ({ value: item.id, label: `${item.name} · ${money(item.price)} (${item.qty} un.)` }))} onChange={addLine} /></Form.Item>
        {lines.map((line) => {
          const item = line.type === 's' ? state.services.find((entry) => entry.id === line.id) : state.products.find((entry) => entry.id === line.id);
          return <div className="sale-line" key={`${line.type}-${line.id}`}>
            <span>{item?.name ?? 'Item removido'}</span><Space><Button size="small" onClick={() => setLines((current) => current.flatMap((entry) => entry === line ? entry.qty <= 1 ? [] : [{ ...entry, qty: entry.qty - 1 }] : [entry]))}>−</Button>{line.qty}<Button size="small" onClick={() => addLine(line.id)}>+</Button></Space><b>{money((item?.price ?? 0) * line.qty)}</b>
          </div>;
        })}
        <Row gutter={12}>
          <Col xs={12}><Form.Item label="Desconto (R$)"><InputNumber min={0} max={billableSubtotal} value={discount} onChange={(value) => setDiscount(Number(value ?? 0))} style={{ width: '100%' }} /></Form.Item></Col>
          <Col xs={12}><Form.Item label="Pagamento"><Select value={pay} onChange={setPay} options={paymentMethods.filter((item) => item.value !== 'assinatura')} /></Form.Item></Col>
        </Row>
        {customer && <Checkbox checked={redeem} disabled={customer.points < state.config.ptsGoal} onChange={(event) => setRedeem(event.target.checked)}>
          Resgatar {state.config.ptsGoal} pontos (−{money(state.config.rewardValue)}) · saldo {customer.points}
        </Checkbox>}
        {subscriptionCredit && <>
          <Alert
            type="info"
            showIcon
            title={`Assinatura ativa: ${subscriptionCredit.plan.name} · ${subscriptionCredit.remaining} crédito(s) disponível(is) neste mês.`}
            style={{ marginTop: 12 }}
          />
          {subscriptionCredit.remaining > 0 && eligibleCreditServices.length > 0 && (
            <Form.Item label="Usar 1 crédito neste serviço" style={{ marginTop: 12 }}>
              <Select
                allowClear
                placeholder="Cobrar o serviço normalmente"
                value={selectedCreditServiceId || undefined}
                options={eligibleCreditServices.map((id) => ({ value: id, label: state.services.find((item) => item.id === id)?.name ?? 'Serviço' }))}
                onChange={(value) => setCreditServiceId(value ?? '')}
              />
            </Form.Item>
          )}
        </>}
        {pay === 'fiado' && !clientId && <Alert type="warning" showIcon title="Fiado só pode ser registrado para um cliente cadastrado." style={{ marginTop: 12 }} />}
        <div className="checkout-total"><Text type="secondary">Subtotal {money(subtotal)}{creditCoveredPrice ? ` · crédito −${money(creditCoveredPrice)}` : ''}{finalDiscount ? ` · desconto −${money(finalDiscount)}` : ''}</Text><Title level={2}>{money(totalDue)}</Title></div>
        {lines.some((line) => line.type === 'p' && (state.products.find((item) => item.id === line.id)?.qty ?? 0) < line.qty) && <Alert type="error" title="Estoque insuficiente para um dos produtos." />}
      </Form>
    </Modal>
  );
}

function BookingModal({
  open,
  state,
  onClose,
  onSave,
}: {
  open: boolean;
  state: BarberState;
  onClose: () => void;
  onSave: (appointment: Appointment) => void;
}) {
  const [step, setStep] = useState(0);
  const [serviceIds, setServiceIds] = useState<string[]>([]);
  const [proId, setProId] = useState('any');
  const [date, setDate] = useState(dateFromOffset(1));
  const [start, setStart] = useState<number | null>(null);
  const [form] = Form.useForm();
  useEffect(() => {
    if (open) {
      setStep(0);
      setServiceIds([]);
      setProId('any');
      setDate(dateFromOffset(1));
      setStart(null);
      form.resetFields();
    }
  }, [open, form]);
  const duration = serviceIds.reduce((sum, id) => sum + (state.services.find((item) => item.id === id)?.dur ?? 0), 0);
  const options = useMemo(() => {
    if (!duration || dayIsClosed(state.config, date)) return [];
    const candidates = proId === 'any' ? state.pros.filter((item) => item.active) : state.pros.filter((item) => item.id === proId && item.active);
    const slots: { time: number; professional: Professional }[] = [];
    for (let time = minutes(state.config.open); time + duration <= minutes(state.config.close); time += state.config.slot) {
      const professional = candidates.find((person) => !state.appts.some((item) =>
        item.proId === person.id &&
        item.date === date &&
        !['cancelado', 'faltou'].includes(item.status) &&
        time < item.start + item.dur &&
        item.start < time + duration,
      ));
      if (professional) slots.push({ time, professional });
    }
    return slots;
  }, [date, duration, proId, state]);
  const next = () => {
    if (step === 0 && !serviceIds.length) return;
    if (step === 1 && start === null) return;
    setStep((current) => current + 1);
  };
  const save = (values: { name: string; phone: string }) => {
    const slot = options.find((item) => item.time === start);
    if (!slot) return;
    const name = values.name.trim();
    const existing = state.clients.find((item) => item.name.toLowerCase() === name.toLowerCase());
    onSave({
      id: uid(),
      date,
      start: slot.time,
      dur: duration,
      proId: slot.professional.id,
      clientId: existing?.id ?? uid(),
      clientName: existing?.name ?? name,
      phone: values.phone.trim(),
      services: serviceIds,
      status: 'agendado',
      notes: 'Autoagendamento',
    });
  };
  return <Modal title="Agende seu horário" open={open} onCancel={onClose} destroyOnHidden footer={
    step === 0
      ? <Button type="primary" disabled={!serviceIds.length} onClick={next}>Escolher horário</Button>
      : <Space>
          <Button onClick={() => setStep(step - 1)}>Voltar</Button>
          {step === 1
            ? <Button type="primary" disabled={start === null} onClick={next}>Continuar</Button>
            : <Button type="primary" onClick={() => form.submit()}>Confirmar horário</Button>}
        </Space>
  }>
    <div className="booking-steps"><Tag color={step === 0 ? 'gold' : 'default'}>1 · Serviços</Tag><Tag color={step === 1 ? 'gold' : 'default'}>2 · Horário</Tag><Tag color={step === 2 ? 'gold' : 'default'}>3 · Contato</Tag></div>
    {step === 0 && <>
      <Checkbox.Group value={serviceIds} onChange={(items) => setServiceIds(items as string[])} className="service-choices">
        {state.services.filter((item) => item.active).map((item) => <Checkbox key={item.id} value={item.id}>{item.name} · {item.dur} min · {money(item.price)}</Checkbox>)}
      </Checkbox.Group>
      <Select value={proId} onChange={setProId} options={[{ value: 'any', label: 'Sem preferência' }, ...state.pros.filter((item) => item.active).map((item) => ({ value: item.id, label: item.name }))]} style={{ width: '100%', marginTop: 16 }} />
    </>}
    {step === 1 && <>
      <Input type="date" min={today()} value={date} onChange={(event) => { setDate(event.target.value); setStart(null); }} />
      <div className="time-choices">{options.map((slot) => <Button key={slot.time} type={start === slot.time ? 'primary' : 'default'} onClick={() => setStart(slot.time)}>{clock(slot.time)} · {slot.professional.name}</Button>)}</div>
      {!options.length && <EmptyState text="Não há horários disponíveis. Escolha outra data ou profissional." />}
    </>}
    {step === 2 && <Form form={form} layout="vertical" onFinish={save}>
      <Form.Item name="name" label="Seu nome" rules={[{ required: true, whitespace: true }]}><Input autoFocus /></Form.Item>
      <Form.Item name="phone" label="WhatsApp" rules={[{ required: true }]}><Input /></Form.Item>
    </Form>}
  </Modal>;
}

function EmptyState({ text }: { text: string }) {
  return <div className="empty-state"><Text type="secondary">{text}</Text></div>;
}

export default App;
