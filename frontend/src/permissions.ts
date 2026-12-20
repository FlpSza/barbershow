export const staffModules = [
  { key: 'agenda', label: 'Agenda própria', editLabel: 'Criar e editar horários' },
  { key: 'cash', label: 'Caixa próprio', editLabel: 'Registrar faturamento', fixedReadOnly: true },
  { key: 'clients', label: 'Clientes', editLabel: 'Criar e editar clientes' },
  { key: 'services', label: 'Serviços', editLabel: 'Criar e editar serviços' },
  { key: 'team', label: 'Perfil próprio da equipe', editLabel: 'Editar equipe', fixedReadOnly: true },
  { key: 'subscriptions', label: 'Assinaturas', editLabel: 'Alterar planos e pagamentos', fixedReadOnly: true },
  { key: 'inventory', label: 'Estoque', editLabel: 'Editar produtos e quantidades' },
  { key: 'finance', label: 'Financeiro agregado', editLabel: 'Alterar despesas' },
  { key: 'self', label: 'Autoagenda', editLabel: 'Criar horários pela autoagenda' },
] as const;

export type StaffModuleKey = typeof staffModules[number]['key'];
export interface ModulePermission {
  view: boolean;
  edit: boolean;
}
export type StaffPermissions = Record<StaffModuleKey, ModulePermission>;

export const defaultStaffPermissions: StaffPermissions = {
  agenda: { view: true, edit: true },
  cash: { view: true, edit: false },
  clients: { view: true, edit: false },
  services: { view: true, edit: true },
  team: { view: true, edit: false },
  subscriptions: { view: true, edit: false },
  inventory: { view: true, edit: false },
  finance: { view: true, edit: false },
  self: { view: true, edit: true },
};

export function normalizeStaffPermissions(value: unknown): StaffPermissions {
  const permissions = Object.fromEntries(
    staffModules.map(({ key }) => [key, { ...defaultStaffPermissions[key] }]),
  ) as StaffPermissions;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return permissions;

  for (const { key } of staffModules) {
    const moduleValue = (value as Record<string, unknown>)[key];
    if (!moduleValue || typeof moduleValue !== 'object' || Array.isArray(moduleValue)) continue;
    const settings = moduleValue as Record<string, unknown>;
    permissions[key] = {
      view: typeof settings.view === 'boolean' ? settings.view : permissions[key].view,
      edit: typeof settings.edit === 'boolean' ? settings.edit : permissions[key].edit,
    };
  }

  for (const { key } of staffModules) {
    if (!permissions[key].view) permissions[key].edit = false;
  }
  permissions.cash.edit = false;
  permissions.team.edit = false;
  permissions.subscriptions.edit = false;
  if (!permissions.agenda.view) {
    permissions.self.view = false;
    permissions.self.edit = false;
  }
  if (!permissions.agenda.edit) permissions.self.edit = false;
  if (!permissions.services.view) {
    permissions.agenda.edit = false;
    permissions.self.view = false;
    permissions.self.edit = false;
  }

  return permissions;
}

export function canViewModule(role: string, permissions: StaffPermissions, key: StaffModuleKey): boolean {
  return role === 'owner' || permissions[key].view;
}

export function canEditModule(role: string, permissions: StaffPermissions, key: StaffModuleKey): boolean {
  return role === 'owner' || permissions[key].edit;
}
