import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Card, Col, Form, Input, Row, Select, Space, Spin, Switch, Typography, message } from 'antd';
import { ReloadOutlined, UserAddOutlined } from '@ant-design/icons';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Professional } from './data';
import {
  normalizeStaffPermissions,
  staffModules,
  type StaffModuleKey,
  type StaffPermissions,
} from './permissions';

const { Text, Title } = Typography;

interface TeamMember {
  user_id: string;
  email: string;
  role: 'owner' | 'staff';
  professional_id: string | null;
  permissions: StaffPermissions;
  created_at: string;
}

async function inviteErrorMessage(error: unknown) {
  let detail = error instanceof Error ? error.message : String(error);
  if (error && typeof error === 'object' && 'context' in error && error.context instanceof Response) {
    try {
      const body: unknown = await error.context.json();
      if (body && typeof body === 'object' && 'error' in body && typeof body.error === 'string') detail = body.error;
    } catch {
      // Keep the original Supabase error if the response is not JSON.
    }
  }
  const knownErrors: Record<string, string> = {
    professional_already_linked: 'Este profissional já está vinculado a outra conta.',
    account_already_linked: 'Este e-mail já está vinculado a outra barbearia ou função.',
    owner_required: 'Somente a gerente pode enviar convites.',
    invited_user_could_not_be_linked: 'O convite foi iniciado, mas o vínculo falhou. Atualize a equipe antes de tentar novamente.',
    manager_link_failed: 'Não foi possível vincular essa conta como gerente. Tente novamente.',
    manager_promotion_failed: 'Não foi possível promover essa conta a gerente. Tente novamente.',
    invalid_member_role: 'Selecione um tipo de usuário válido.',
  };
  return knownErrors[detail] ?? detail;
}

export default function AccessControlPage({
  client,
  shopId,
  professionals,
}: {
  client: SupabaseClient;
  shopId: string;
  professionals: Professional[];
}) {
  const [messageApi, contextHolder] = message.useMessage();
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [inviting, setInviting] = useState(false);
  const [savingMember, setSavingMember] = useState('');
  const [selectedMemberId, setSelectedMemberId] = useState<string>();
  const [loadError, setLoadError] = useState('');
  const [inviteProfessionalId, setInviteProfessionalId] = useState<string>();
  const [professionalRequired, setProfessionalRequired] = useState(false);
  const [form] = Form.useForm();
  const inviteRole = Form.useWatch('role', form) ?? 'staff';
  const activeProfessionals = professionals.filter((person) => person.active && !person.archived);
  const selectedMember = members.find((member) => member.user_id === selectedMemberId);

  const loadMembers = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    const { data, error } = await client.rpc('get_barbershop_team', { p_shop_id: shopId });
    if (error) {
      setLoadError(error.message);
      setLoading(false);
      return;
    }

    const rows = Array.isArray(data) ? data : [];
    setMembers(rows.map((member) => ({
      ...member,
      role: member.role === 'owner' ? 'owner' : 'staff',
      permissions: normalizeStaffPermissions(member.permissions),
    })) as TeamMember[]);
    setLoading(false);
  }, [client, shopId]);

  useEffect(() => { void loadMembers(); }, [loadMembers]);

  useEffect(() => {
    if (inviteRole === 'owner') {
      setInviteProfessionalId(undefined);
      setProfessionalRequired(false);
    }
  }, [inviteRole]);

  const inviteMember = async (values: { email: string; role: 'owner' | 'staff' }) => {
    if (values.role === 'staff' && !inviteProfessionalId) {
      setProfessionalRequired(true);
      return;
    }
    setInviting(true);
    try {
      const { data, error } = await client.functions.invoke('invite-staff', {
        body: {
          email: values.email.trim(),
          role: values.role,
          professionalId: values.role === 'staff' ? inviteProfessionalId : undefined,
          shopId,
        },
      });
      if (error) {
        messageApi.error(`Não foi possível convidar: ${await inviteErrorMessage(error)}`);
        return;
      }

      const roleLabel = values.role === 'owner' ? 'gerente' : 'funcionário';
      const successMessage = data?.invited
        ? `Convite de ${roleLabel} enviado para ${values.email}. A pessoa definirá a própria senha pelo link seguro.`
        : data?.promoted
          ? `A conta existente de ${values.email} agora é gerente da barbearia.`
          : data?.alreadyLinked
            ? `Esta conta já está vinculada como ${roleLabel}.`
            : values.role === 'owner'
              ? `Conta existente vinculada como gerente. A pessoa pode entrar com a senha atual ou usar “Esqueci minha senha”.`
              : `Conta existente vinculada a ${professionals.find((person) => person.id === inviteProfessionalId)?.name ?? 'este profissional'}. A pessoa pode entrar com a senha atual ou usar “Esqueci minha senha”.`;
      messageApi.success(successMessage);
      form.resetFields();
      setInviteProfessionalId(undefined);
      setProfessionalRequired(false);
      await loadMembers();
    } catch (error) {
      messageApi.error(`Não foi possível convidar o funcionário: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setInviting(false);
    }
  };

  const updatePermission = async (
    member: TeamMember,
    module: StaffModuleKey,
    setting: 'view' | 'edit',
    checked: boolean,
  ) => {
    const next = normalizeStaffPermissions(member.permissions);
    next[module][setting] = checked;

    if (module === 'agenda' && setting === 'view' && !checked) {
      next.agenda.edit = false;
      next.self.view = false;
      next.self.edit = false;
    }
    if (module === 'agenda' && setting === 'edit' && !checked) next.self.edit = false;
    if (module === 'services' && setting === 'view' && !checked) {
      next.agenda.edit = false;
      next.self.edit = false;
    }
    if (module === 'self' && setting === 'view' && !checked) next.self.edit = false;

    setSavingMember(member.user_id);
    const { error } = await client.rpc('set_barbershop_member_permissions', {
      p_shop_id: shopId,
      p_user_id: member.user_id,
      p_permissions: next,
    });
    if (error) {
      messageApi.error(`Não foi possível salvar as permissões: ${error.message}`);
      setSavingMember('');
      return;
    }
    setMembers((current) => current.map((item) => item.user_id === member.user_id
      ? { ...item, permissions: next }
      : item));
    setSavingMember('');
  };

  const changeProfessional = async (member: TeamMember, professionalId: string) => {
    if (professionalId === member.professional_id) return;
    setSavingMember(member.user_id);
    const { error } = await client.rpc('add_barbershop_member', {
      p_email: member.email,
      p_professional_id: professionalId,
    });
    if (error) {
      messageApi.error(`Não foi possível alterar o profissional: ${error.message}`);
      setSavingMember('');
      return;
    }
    messageApi.success('Vínculo profissional atualizado.');
    await loadMembers();
    setSavingMember('');
  };

  return <>
    {contextHolder}
    <div className="access-page">
      <div className="page-heading">
        <div>
          <Title level={2}>Acessos da equipe</Title>
          <Text type="secondary">Configure os acessos dos funcionários. Gerentes têm acesso completo à barbearia.</Text>
        </div>
        <Button icon={<ReloadOutlined />} onClick={() => void loadMembers()} loading={loading}>Atualizar</Button>
      </div>

      <Card title="Convidar usuário" className="section-card">
        <Text type="secondary">Novos usuários recebem um link por e-mail para criar a própria senha. Senhas nunca são enviadas por e-mail.</Text>
        <Form form={form} layout="vertical" onFinish={(values) => void inviteMember(values)} className="invite-form">
          <Row gutter={12} align="bottom">
            <Col xs={24} md={inviteRole === 'staff' ? 8 : 10}>
              <Form.Item name="email" label="E-mail" rules={[{ required: true }, { type: 'email', message: 'Informe um e-mail válido.' }]}>
                <Input type="email" autoComplete="email" placeholder="pessoa@exemplo.com" />
              </Form.Item>
            </Col>
            <Col xs={24} md={inviteRole === 'staff' ? 5 : 6}>
              <Form.Item name="role" label="Tipo de usuário" initialValue="staff" rules={[{ required: true }]}>
                <Select options={[
                  { value: 'staff', label: 'Funcionário' },
                  { value: 'owner', label: 'Gerente · acesso completo' },
                ]} />
              </Form.Item>
            </Col>
            {inviteRole === 'staff' && <Col xs={24} md={7}>
              <Form.Item
                label="Profissional vinculado"
                required
                validateStatus={professionalRequired && !inviteProfessionalId ? 'error' : undefined}
                help={professionalRequired && !inviteProfessionalId ? 'Escolha o profissional.' : undefined}
              >
                <Select
                  aria-label="Profissional vinculado ao convite"
                  value={inviteProfessionalId}
                  placeholder={activeProfessionals.length ? 'Selecione um profissional' : 'Cadastre um profissional ativo primeiro'}
                  showSearch
                  optionFilterProp="label"
                  disabled={!activeProfessionals.length}
                  options={activeProfessionals.map((person) => ({ value: person.id, label: person.name }))}
                  onChange={(value: string) => {
                    setInviteProfessionalId(value);
                    setProfessionalRequired(false);
                  }}
                />
              </Form.Item>
            </Col>}
            <Col xs={24} md={inviteRole === 'staff' ? 4 : 8}>
              <Form.Item>
                <Button type="primary" htmlType="submit" icon={<UserAddOutlined />} loading={inviting} block>Enviar convite</Button>
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Card>

      {loadError && <Alert type="error" showIcon title="Não foi possível carregar a equipe." description={loadError} className="section-card" />}
      {loading ? <div className="access-loading"><Spin /></div> : members.length === 0 ? (
        <Card><Text type="secondary">Ainda não há outros usuários vinculados a esta barbearia.</Text></Card>
      ) : (
        <div className="access-members">
          <Card>
            <Form.Item label="Selecionar usuário para configurar" style={{ marginBottom: 0 }}>
              <Select
                showSearch
                allowClear
                aria-label="Selecionar usuário para configurar"
                placeholder="Selecione um funcionário ou gerente"
                optionFilterProp="label"
                value={selectedMember?.user_id}
                disabled={!!savingMember}
                onChange={setSelectedMemberId}
                options={members.map((member) => {
                  const professional = professionals.find((person) => person.id === member.professional_id);
                  return {
                    value: member.user_id,
                    label: `${professional?.name ?? (member.role === 'owner' ? 'Gerente' : 'Profissional não encontrado')} · ${member.email}`,
                  };
                })}
              />
            </Form.Item>
          </Card>
          {selectedMember && (() => {
            const member = selectedMember;
            const professional = professionals.find((person) => person.id === member.professional_id);
            return <Card
              key={member.user_id}
              title={<Space direction="vertical" size={0}><Text strong>{member.email}</Text><Text type="secondary">{member.role === 'owner' ? 'Gerente · acesso completo' : professional ? `${professional.name}${professional.archived ? ' · arquivado' : !professional.active ? ' · inativo' : ''}` : 'Profissional não encontrado'}</Text></Space>}
              extra={savingMember === member.user_id ? <Spin size="small" /> : null}
            >
              {member.role === 'owner' ? (
                <Alert type="info" showIcon message="Gerente" description="Esta conta tem acesso completo à barbearia e pode administrar os demais usuários." />
              ) : <>
                <Form.Item label="Profissional vinculado">
                  <Select
                    value={member.professional_id ?? undefined}
                    options={[
                      ...(professional && !professional.active ? [{ value: professional.id, label: `${professional.name}${professional.archived ? ' · arquivado' : ' · inativo'}` }] : []),
                      ...activeProfessionals.map((person) => ({ value: person.id, label: person.name })),
                    ]}
                    disabled={savingMember === member.user_id}
                    onChange={(value) => void changeProfessional(member, value)}
                  />
                </Form.Item>
                <div className="permission-list">
                  {staffModules.map((module) => {
                    const { key, label, editLabel } = module;
                    const fixedReadOnly = 'fixedReadOnly' in module && module.fixedReadOnly;
                    const permission = member.permissions[key];
                    const viewDisabled = key === 'self' && (!member.permissions.agenda.view || !member.permissions.services.view);
                    const editDisabled = !!fixedReadOnly ||
                      !permission.view ||
                      (key === 'agenda' && !member.permissions.services.view) ||
                      (key === 'self' && (!member.permissions.agenda.edit || !member.permissions.services.view));
                    return <div className="permission-row" key={key}>
                      <div className="permission-module">
                        <Text strong>{label}</Text>
                        {fixedReadOnly && <Text type="secondary">Somente consulta</Text>}
                      </div>
                      <label className="permission-control">
                        <span>Ver</span>
                        <Switch
                          size="small"
                          checked={permission.view}
                          disabled={savingMember === member.user_id || viewDisabled}
                          onChange={(checked) => void updatePermission(member, key, 'view', checked)}
                        />
                      </label>
                      <label className="permission-control permission-edit">
                        <span>{editLabel}</span>
                        <Switch
                          size="small"
                          checked={permission.edit}
                          disabled={savingMember === member.user_id || editDisabled}
                          onChange={(checked) => void updatePermission(member, key, 'edit', checked)}
                        />
                      </label>
                    </div>;
                  })}
                </div>
              </>}
            </Card>;
          })()}
        </div>
      )}
    </div>
  </>;
}
