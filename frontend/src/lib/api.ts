// HR Portal API client.
// Talks to the FastAPI backend on port 8001 by default.

const getApiBaseUrl = (): string => {
  if (process.env.NEXT_PUBLIC_API_URL) {
    return process.env.NEXT_PUBLIC_API_URL;
  }
  if (typeof window !== 'undefined') {
    const hostname = window.location.hostname;
    const protocol = window.location.protocol;
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      return 'http://localhost:8001';
    }
    return `${protocol}//${hostname}:8001`;
  }
  return 'http://localhost:8001';
};

const API_BASE_URL = getApiBaseUrl();

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public data?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export class ServerNotRespondingError extends Error {
  constructor() {
    super('Server not responding');
    this.name = 'ServerNotRespondingError';
  }
}

async function handleResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new ApiError(
      (data as { message?: string; detail?: string } | null)?.message ||
        (data as { detail?: string } | null)?.detail ||
        `HTTP error ${response.status}`,
      response.status,
      data,
    );
  }
  return response.json();
}

async function fetchWithErrorHandling<T>(
  endpoint: string,
  options?: RequestInit,
): Promise<T> {
  try {
    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      credentials: 'include',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
        ...options?.headers,
      },
    });
    return handleResponse<T>(response);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ServerNotRespondingError();
  }
}

// --- Types ---

export interface HRUser {
  id: string;
  email: string;
  name: string;
  employee_code: string;
  role: string;
  profile_image?: string;
  is_active?: boolean;
  is_activated?: boolean;
  is_superuser?: boolean;
  created_at?: string | null;
  updated_at?: string | null;
  employee?: Employee | null;
  access_groups?: { id: string; name: string }[];
}

export interface Employee {
  id: string;
  user_id?: string | null;
  has_user?: boolean;
  employee_code: string;
  first_name: string;
  last_name: string;
  full_name: string;
  email: string;
  phone?: string | null;
  job_title?: string | null;
  department_id?: string | null;
  department_name?: string | null;
  manager_id?: string | null;
  hire_date?: string | null;
  contract_type: string;
  status: string;
  salary?: number | null;
  currency?: string;
  date_of_birth?: string | null;
  nationality?: string | null;
  address?: string | null;
}

export interface AccessGroup {
  id: string;
  name: string;
  description?: string;
  user_ids: string[];
  menu_keys: string[];
  users?: HRUser[];
  user_count?: number;
  menu_count?: number;
  created_at?: string | null;
}

export interface MenuDefinition {
  key: string;
  label: string;
}

export interface Department {
  id: string;
  name_en: string;
  name_ar?: string | null;
  manager_id?: string | null;
  employee_count?: number;
}

export interface LeaveType {
  id: string;
  name_en: string;
  name_ar?: string | null;
  default_days_per_year: number;
  is_paid: boolean;
  color: string;
  duration_type?: string;
  count_as?: string;
  requires_allocation?: boolean;
  allow_employee_allocation_request?: boolean;
  request_approval?: string;
  allocation_approval?: string;
  allow_negative?: boolean;
  negative_cap?: number;
  require_supporting_document?: boolean;
  ignore_public_holidays?: boolean;
  hide_on_dashboard?: boolean;
  eligible_for_accrual_rate?: boolean;
  is_active?: boolean;
}

export interface AccrualMilestone {
  id?: string;
  plan_id?: string;
  name?: string;
  sequence?: number;
  milestone_start?: string;
  after_value?: number;
  after_unit?: string;
  accrual_amount: number;
  frequency: string;
  frequency_day?: number | null;
  frequency_day_2?: number | null;
  frequency_month?: number | null;
  frequency_month_2?: number | null;
  yearly_cap?: number | null;
  balance_cap?: number | null;
  carry_over_policy?: string;
  carry_over_limit?: number | null;
  carry_over_validity_value?: number | null;
  carry_over_validity_unit?: string | null;
}

export interface AccrualPlan {
  id: string;
  name: string;
  description?: string;
  accrued_gain_time: string;
  based_on_worked_time: boolean;
  carry_over_time: string;
  carry_over_month?: number | null;
  carry_over_day?: number | null;
  seniority_from?: string;
  is_active: boolean;
  milestones: AccrualMilestone[];
  milestone_count?: number;
}

/** Odoo-style allocation workflow: draft → confirm → validate | refuse | cancel */
export type AllocationStatus = 'draft' | 'confirm' | 'validate' | 'refuse' | 'cancel' | string;

export interface LeaveAllocation {
  id: string;
  name: string;
  employee_id: string;
  employee_name?: string;
  leave_type_id: string;
  leave_type_name?: string;
  allocation_type: 'regular' | 'accrual' | string;
  accrual_plan_id?: string | null;
  accrual_plan_name?: string | null;
  number_of_days: number;
  start_date: string;
  end_date?: string | null;
  status: AllocationStatus;
  notes?: string;
  last_accrual_date?: string | null;
  accrued_this_year?: number;
  approval_stage?: string | null;
  first_approver_id?: string | null;
  second_approver_id?: string | null;
  allocation_approval?: string;
}

export interface LeaveBalance {
  id?: string;
  employee_id?: string;
  employee_name?: string;
  leave_type_id: string;
  leave_type_name: string;
  year?: number;
  entitled: number;
  allocated?: number;
  accrued?: number;
  carried_over?: number;
  taken: number;
  remaining: number;
}

export interface PublicHoliday {
  id: string;
  name_en: string;
  name_ar?: string | null;
  date: string;
  company_id?: string | null;
  company_name?: string | null;
  is_active: boolean;
  created_at?: string | null;
}

export interface LeaveRequest {
  id: string;
  employee_id: string;
  employee_name: string;
  leave_type_id: string;
  leave_type_name: string;
  from_date: string;
  to_date: string;
  days: number;
  duration_type?: string;
  half_day_period?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  reason?: string | null;
  document_id?: string | null;
  document?: EmployeeDocument | null;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled' | string;
  approver_id?: string | null;
  approver_note?: string | null;
  approval_stage?: string | null;
  first_approver_id?: string | null;
  second_approver_id?: string | null;
  request_approval?: string;
  can_approve?: boolean;
  submitted_at?: string | null;
  decided_at?: string | null;
}

export interface AttendanceRecord {
  id: string;
  employee_id: string;
  date: string;
  check_in?: string | null;
  check_out?: string | null;
  source: string;
  status: string;
  notes?: string | null;
}

export interface Payslip {
  id: string;
  employee_id: string;
  employee_name: string;
  period_start: string;
  period_end: string;
  gross: number;
  deductions: number;
  net: number;
  currency: string;
  status: string;
  pdf_url?: string | null;
  notes?: string | null;
}

export interface EmployeeDocument {
  id: string;
  employee_id: string;
  document_type: string;
  title: string;
  filename?: string | null;
  storage_path?: string | null;
  mime_type?: string | null;
  notes?: string | null;
  uploaded_at?: string | null;
}

export interface Announcement {
  id: string;
  title_en: string;
  title_ar?: string | null;
  body_en: string;
  body_ar?: string | null;
  audience: string;
  published_at?: string | null;
  author_id?: string | null;
}

export interface DashboardStatsAdmin {
  total_employees: number;
  active_employees: number;
  on_leave_today: number;
  pending_leaves: number;
  present_today: number;
}

export interface DashboardStatsEmployee {
  pending_leaves: number;
  approved_leaves_this_year: number;
  days_taken_this_year: number;
  checked_in_today: boolean;
  checked_out_today: boolean;
}

export interface DashboardResponse {
  role: string;
  stats: DashboardStatsAdmin | DashboardStatsEmployee;
  recent_announcements: Announcement[];
  today: string;
}

// --- API ---

export const api = {
  healthCheck: () => fetchWithErrorHandling<{ status: string }>('/api/health'),

  getFeatures: () =>
    fetchWithErrorHandling<{
      enable_announcements: boolean;
      enable_documents: boolean;
      enable_payroll: boolean;
      enable_leaves: boolean;
      enable_attendance: boolean;
    }>('/api/features'),

  getCompany: () =>
    fetchWithErrorHandling<{
      id: string | number | null;
      name: string;
      logo_url: string | null;
      logo: string | null;
      email?: string;
      phone?: string;
      website?: string;
      address?: string;
    }>('/api/company'),

  updateCompany: (data: {
    name?: string;
    email?: string;
    phone?: string;
    website?: string;
    address?: string;
    logo_url?: string | null;
  }) =>
    fetchWithErrorHandling<{
      success: boolean;
      company: {
        id: string | number | null;
        name: string;
        logo_url: string | null;
        logo: string | null;
        email?: string;
        phone?: string;
        website?: string;
        address?: string;
      };
    }>('/api/company', {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  getMyMenus: () =>
    fetchWithErrorHandling<{
      menus: string[];
      is_superuser: boolean;
      available_menus: MenuDefinition[];
    }>('/api/auth/menus'),

  listMenus: () =>
    fetchWithErrorHandling<{ menus: MenuDefinition[] }>('/api/menus'),

  listUsers: (search?: string) => {
    const qs = new URLSearchParams();
    if (search) qs.set('search', search);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return fetchWithErrorHandling<{ users: HRUser[]; total: number }>(
      `/api/users${suffix}`,
    );
  },

  listAvailableEmployees: () =>
    fetchWithErrorHandling<{ employees: Employee[] }>(
      '/api/users/available-employees',
    ),

  getUser: (id: string) =>
    fetchWithErrorHandling<{ user: HRUser }>(`/api/users/${id}`),

  createUser: (data: {
    employee_id: string;
    role?: string;
    is_superuser?: boolean;
  }) =>
    fetchWithErrorHandling<{ success: boolean; user: HRUser }>('/api/users', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateUser: (
    id: string,
    data: Partial<{
      role: string;
      is_active: boolean;
      is_superuser: boolean;
      name: string;
    }>,
  ) =>
    fetchWithErrorHandling<{ success: boolean; user: HRUser }>(
      `/api/users/${id}`,
      { method: 'PATCH', body: JSON.stringify(data) },
    ),

  setUserPassword: (id: string, password: string) =>
    fetchWithErrorHandling<{ success: boolean; message: string; user: HRUser }>(
      `/api/users/${id}/set-password`,
      { method: 'POST', body: JSON.stringify({ password }) },
    ),

  sendUserPasswordLink: (id: string) =>
    fetchWithErrorHandling<{ success: boolean; message: string; user: HRUser }>(
      `/api/users/${id}/send-password-link`,
      { method: 'POST' },
    ),

  listAccessGroups: () =>
    fetchWithErrorHandling<{ access_groups: AccessGroup[] }>(
      '/api/access-groups',
    ),

  getAccessGroup: (id: string) =>
    fetchWithErrorHandling<{ access_group: AccessGroup }>(
      `/api/access-groups/${id}`,
    ),

  createAccessGroup: (data: {
    name: string;
    description?: string;
    user_ids?: string[];
    menu_keys?: string[];
  }) =>
    fetchWithErrorHandling<{ success: boolean; access_group: AccessGroup }>(
      '/api/access-groups',
      { method: 'POST', body: JSON.stringify(data) },
    ),

  updateAccessGroup: (
    id: string,
    data: Partial<{
      name: string;
      description: string;
      user_ids: string[];
      menu_keys: string[];
    }>,
  ) =>
    fetchWithErrorHandling<{ success: boolean; access_group: AccessGroup }>(
      `/api/access-groups/${id}`,
      { method: 'PATCH', body: JSON.stringify(data) },
    ),

  deleteAccessGroup: (id: string) =>
    fetchWithErrorHandling<{ success: boolean; message: string }>(
      `/api/access-groups/${id}`,
      { method: 'DELETE' },
    ),

  // Auth
  login: (email: string, password: string) =>
    fetchWithErrorHandling<{
      success: boolean;
      message: string;
      user?: HRUser;
      token?: string;
      requires_password_setup?: boolean;
    }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  logout: () =>
    fetchWithErrorHandling<{ success: boolean; message: string }>('/api/auth/logout', {
      method: 'POST',
    }),

  me: () =>
    fetchWithErrorHandling<{ success: boolean; user: HRUser }>('/api/auth/me'),

  signupRequest: (email: string, employeeCode: string) =>
    fetchWithErrorHandling<{ success: boolean; message: string }>(
      '/api/auth/signup-request',
      {
        method: 'POST',
        body: JSON.stringify({ email, employee_code: employeeCode }),
      },
    ),

  signup: (email: string, password: string) =>
    fetchWithErrorHandling<{ success: boolean; message: string }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  setNewPassword: (email: string, newPassword: string) =>
    fetchWithErrorHandling<{ success: boolean; message: string }>(
      '/api/auth/set-password',
      {
        method: 'POST',
        body: JSON.stringify({ email, new_password: newPassword }),
      },
    ),

  forgotPassword: (email: string) =>
    fetchWithErrorHandling<{ success: boolean; message: string }>(
      '/api/auth/forgot-password',
      {
        method: 'POST',
        body: JSON.stringify({ email }),
      },
    ),

  resetPassword: (email: string, token: string, newPassword: string) =>
    fetchWithErrorHandling<{ success: boolean; message: string }>(
      '/api/auth/reset-password',
      {
        method: 'POST',
        body: JSON.stringify({ email, token, new_password: newPassword }),
      },
    ),

  // Profile
  getProfile: () =>
    fetchWithErrorHandling<{ user: HRUser; employee: Employee | null }>('/api/profile'),

  updateProfile: (data: Partial<HRUser & Employee>) =>
    fetchWithErrorHandling<{ success: boolean; message: string }>('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  // Dashboard
  getDashboard: () => fetchWithErrorHandling<DashboardResponse>('/api/dashboard'),

  // Departments
  listDepartments: () =>
    fetchWithErrorHandling<{ departments: Department[] }>('/api/departments'),

  createDepartment: (data: Partial<Department>) =>
    fetchWithErrorHandling<{ success: boolean; department: Department }>(
      '/api/departments',
      {
        method: 'POST',
        body: JSON.stringify(data),
      },
    ),

  // Employees
  listEmployees: (params: {
    search?: string;
    department_id?: string;
    status?: string;
    limit?: number;
    offset?: number;
  } = {}) => {
    const qs = new URLSearchParams();
    if (params.search) qs.set('search', params.search);
    if (params.department_id) qs.set('department_id', params.department_id);
    if (params.status) qs.set('status', params.status);
    qs.set('limit', String(params.limit ?? 50));
    qs.set('offset', String(params.offset ?? 0));
    return fetchWithErrorHandling<{
      employees: Employee[];
      total: number;
      limit: number;
      offset: number;
    }>(`/api/employees?${qs.toString()}`);
  },

  getMyEmployee: () =>
    fetchWithErrorHandling<{ employee: Employee }>('/api/employees/me'),

  getEmployee: (id: string) =>
    fetchWithErrorHandling<{ employee: Employee }>(`/api/employees/${id}`),

  createEmployee: (data: Partial<Employee> & { role?: string }) =>
    fetchWithErrorHandling<{ success: boolean; employee: Employee }>(
      '/api/employees',
      {
        method: 'POST',
        body: JSON.stringify(data),
      },
    ),

  updateEmployee: (id: string, data: Partial<Employee>) =>
    fetchWithErrorHandling<{ success: boolean; employee: Employee }>(
      `/api/employees/${id}`,
      {
        method: 'PATCH',
        body: JSON.stringify(data),
      },
    ),

  deleteEmployee: (id: string) =>
    fetchWithErrorHandling<{ success: boolean; message: string }>(
      `/api/employees/${id}`,
      { method: 'DELETE' },
    ),

  // Attendance
  checkIn: (data: { notes?: string; source?: string } = {}) =>
    fetchWithErrorHandling<{ success: boolean; attendance: AttendanceRecord; message?: string }>(
      '/api/attendance/check-in',
      { method: 'POST', body: JSON.stringify(data) },
    ),

  checkOut: (data: { notes?: string } = {}) =>
    fetchWithErrorHandling<{ success: boolean; attendance: AttendanceRecord }>(
      '/api/attendance/check-out',
      { method: 'POST', body: JSON.stringify(data) },
    ),

  myAttendance: (params: { from_date?: string; to_date?: string; limit?: number } = {}) => {
    const qs = new URLSearchParams();
    if (params.from_date) qs.set('from_date', params.from_date);
    if (params.to_date) qs.set('to_date', params.to_date);
    qs.set('limit', String(params.limit ?? 60));
    return fetchWithErrorHandling<{ records: AttendanceRecord[] }>(
      `/api/attendance/me?${qs.toString()}`,
    );
  },

  allAttendance: (params: {
    from_date?: string;
    to_date?: string;
    employee_id?: string;
    limit?: number;
    offset?: number;
  } = {}) => {
    const qs = new URLSearchParams();
    if (params.from_date) qs.set('from_date', params.from_date);
    if (params.to_date) qs.set('to_date', params.to_date);
    if (params.employee_id) qs.set('employee_id', params.employee_id);
    qs.set('limit', String(params.limit ?? 200));
    qs.set('offset', String(params.offset ?? 0));
    return fetchWithErrorHandling<{
      records: AttendanceRecord[];
      total: number;
      limit: number;
      offset: number;
    }>(`/api/attendance?${qs.toString()}`);
  },

  // Leaves
  listPublicHolidays: (params: { year?: number; company_id?: string } = {}) => {
    const qs = new URLSearchParams();
    if (params.year != null) qs.set('year', String(params.year));
    if (params.company_id) qs.set('company_id', params.company_id);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return fetchWithErrorHandling<{ public_holidays: PublicHoliday[] }>(
      `/api/leaves/public-holidays${suffix}`,
    );
  },

  getPublicHoliday: (id: string) =>
    fetchWithErrorHandling<{ public_holiday: PublicHoliday }>(
      `/api/leaves/public-holidays/${id}`,
    ),

  createPublicHoliday: (data: Partial<PublicHoliday>) =>
    fetchWithErrorHandling<{ success: boolean; public_holiday: PublicHoliday }>(
      '/api/leaves/public-holidays',
      { method: 'POST', body: JSON.stringify(data) },
    ),

  updatePublicHoliday: (id: string, data: Partial<PublicHoliday>) =>
    fetchWithErrorHandling<{ success: boolean; public_holiday: PublicHoliday }>(
      `/api/leaves/public-holidays/${id}`,
      { method: 'PATCH', body: JSON.stringify(data) },
    ),

  deletePublicHoliday: (id: string) =>
    fetchWithErrorHandling<{ success: boolean; message: string }>(
      `/api/leaves/public-holidays/${id}`,
      { method: 'DELETE' },
    ),

  listLeaveTypes: (activeOnly = false) =>
    fetchWithErrorHandling<{ leave_types: LeaveType[] }>(
      `/api/leaves/types${activeOnly ? '?active_only=true' : ''}`,
    ),

  getLeaveType: (id: string) =>
    fetchWithErrorHandling<{ leave_type: LeaveType }>(`/api/leaves/types/${id}`),

  createLeaveType: (data: Partial<LeaveType>) =>
    fetchWithErrorHandling<{ success: boolean; leave_type: LeaveType }>(
      '/api/leaves/types',
      { method: 'POST', body: JSON.stringify(data) },
    ),

  updateLeaveType: (id: string, data: Partial<LeaveType>) =>
    fetchWithErrorHandling<{ success: boolean; leave_type: LeaveType }>(
      `/api/leaves/types/${id}`,
      { method: 'PATCH', body: JSON.stringify(data) },
    ),

  listAccrualPlans: () =>
    fetchWithErrorHandling<{ accrual_plans: AccrualPlan[] }>(
      '/api/leaves/accrual-plans',
    ),

  getAccrualPlan: (id: string) =>
    fetchWithErrorHandling<{ accrual_plan: AccrualPlan }>(
      `/api/leaves/accrual-plans/${id}`,
    ),

  createAccrualPlan: (data: Partial<AccrualPlan> & { milestones?: AccrualMilestone[] }) =>
    fetchWithErrorHandling<{ success: boolean; accrual_plan: AccrualPlan }>(
      '/api/leaves/accrual-plans',
      { method: 'POST', body: JSON.stringify(data) },
    ),

  updateAccrualPlan: (
    id: string,
    data: Partial<AccrualPlan> & { milestones?: AccrualMilestone[] },
  ) =>
    fetchWithErrorHandling<{ success: boolean; accrual_plan: AccrualPlan }>(
      `/api/leaves/accrual-plans/${id}`,
      { method: 'PATCH', body: JSON.stringify(data) },
    ),

  deleteAccrualPlan: (id: string) =>
    fetchWithErrorHandling<{ success: boolean; message: string }>(
      `/api/leaves/accrual-plans/${id}`,
      { method: 'DELETE' },
    ),

  listAllocations: (params: { status?: string; employee_id?: string } = {}) => {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    if (params.employee_id) qs.set('employee_id', params.employee_id);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return fetchWithErrorHandling<{ allocations: LeaveAllocation[] }>(
      `/api/leaves/allocations${suffix}`,
    );
  },

  getAllocation: (id: string) =>
    fetchWithErrorHandling<{ allocation: LeaveAllocation }>(
      `/api/leaves/allocations/${id}`,
    ),

  createAllocation: (data: Partial<LeaveAllocation>) =>
    fetchWithErrorHandling<{ success: boolean; allocation: LeaveAllocation }>(
      '/api/leaves/allocations',
      { method: 'POST', body: JSON.stringify(data) },
    ),

  requestAllocation: (data: {
    leave_type_id: string;
    allocation_type: 'regular' | 'accrual' | string;
    accrual_plan_id?: string;
    number_of_days?: number;
    start_date?: string;
    end_date?: string;
    name?: string;
    notes?: string;
  }) =>
    fetchWithErrorHandling<{ success: boolean; allocation: LeaveAllocation }>(
      '/api/leaves/allocations/request',
      { method: 'POST', body: JSON.stringify(data) },
    ),

  updateAllocation: (id: string, data: Partial<LeaveAllocation>) =>
    fetchWithErrorHandling<{ success: boolean; allocation: LeaveAllocation }>(
      `/api/leaves/allocations/${id}`,
      { method: 'PATCH', body: JSON.stringify(data) },
    ),

  confirmAllocation: (id: string) =>
    fetchWithErrorHandling<{ success: boolean; allocation: LeaveAllocation }>(
      `/api/leaves/allocations/${id}/confirm`,
      { method: 'POST', body: JSON.stringify({}) },
    ),

  approveAllocation: (id: string) =>
    fetchWithErrorHandling<{ success: boolean; allocation: LeaveAllocation }>(
      `/api/leaves/allocations/${id}/approve`,
      { method: 'POST', body: JSON.stringify({}) },
    ),

  refuseAllocation: (id: string) =>
    fetchWithErrorHandling<{ success: boolean; allocation: LeaveAllocation }>(
      `/api/leaves/allocations/${id}/refuse`,
      { method: 'POST', body: JSON.stringify({}) },
    ),

  cancelAllocation: (id: string) =>
    fetchWithErrorHandling<{ success: boolean; allocation: LeaveAllocation }>(
      `/api/leaves/allocations/${id}/cancel`,
      { method: 'POST', body: JSON.stringify({}) },
    ),

  resetAllocationToDraft: (id: string) =>
    fetchWithErrorHandling<{ success: boolean; allocation: LeaveAllocation }>(
      `/api/leaves/allocations/${id}/draft`,
      { method: 'POST', body: JSON.stringify({}) },
    ),

  runAccruals: (asOf?: string) =>
    fetchWithErrorHandling<{
      success: boolean;
      as_of: string;
      allocations_processed: number;
      total_posted: number;
    }>('/api/leaves/accruals/run', {
      method: 'POST',
      body: JSON.stringify(asOf ? { as_of: asOf } : {}),
    }),

  runCarryOver: (fromYear: number, toYear: number) =>
    fetchWithErrorHandling<{
      success: boolean;
      total_carried: number;
    }>('/api/leaves/accruals/carry-over', {
      method: 'POST',
      body: JSON.stringify({ from_year: fromYear, to_year: toYear }),
    }),

  listLeaveRequests: (params: { status?: string; limit?: number; offset?: number } = {}) => {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    qs.set('limit', String(params.limit ?? 50));
    qs.set('offset', String(params.offset ?? 0));
    return fetchWithErrorHandling<{
      leave_requests: LeaveRequest[];
      total: number;
      limit: number;
      offset: number;
    }>(`/api/leaves/requests?${qs.toString()}`);
  },

  getLeaveRequest: (id: string) =>
    fetchWithErrorHandling<{ leave_request: LeaveRequest }>(
      `/api/leaves/requests/${id}`,
    ),

  createLeaveRequest: (data: {
    leave_type_id: string;
    from_date: string;
    to_date: string;
    reason?: string;
    half_day_period?: string;
    start_time?: string;
    end_time?: string;
    document_id?: string;
    attachment?: Partial<EmployeeDocument>;
    employee_id?: string;
  }) =>
    fetchWithErrorHandling<{ success: boolean; leave_request: LeaveRequest }>(
      '/api/leaves/requests',
      { method: 'POST', body: JSON.stringify(data) },
    ),

  previewLeaveRequest: (params: {
    leave_type_id: string;
    from_date: string;
    to_date?: string;
    employee_id?: string;
    half_day_period?: string;
    start_time?: string;
    end_time?: string;
  }) => {
    const qs = new URLSearchParams();
    qs.set('leave_type_id', params.leave_type_id);
    qs.set('from_date', params.from_date);
    if (params.to_date) qs.set('to_date', params.to_date);
    if (params.employee_id) qs.set('employee_id', params.employee_id);
    if (params.half_day_period) qs.set('half_day_period', params.half_day_period);
    if (params.start_time) qs.set('start_time', params.start_time);
    if (params.end_time) qs.set('end_time', params.end_time);
    return fetchWithErrorHandling<{
      days: number;
      duration_type: string;
      employee_id: string;
      employee_name: string;
      department_name?: string | null;
    }>(`/api/leaves/requests/preview?${qs.toString()}`);
  },

  approveLeave: (id: string, note?: string) =>
    fetchWithErrorHandling<{ success: boolean; leave_request: LeaveRequest }>(
      `/api/leaves/requests/${id}/approve`,
      { method: 'POST', body: JSON.stringify({ note }) },
    ),

  rejectLeave: (id: string, note?: string) =>
    fetchWithErrorHandling<{ success: boolean; leave_request: LeaveRequest }>(
      `/api/leaves/requests/${id}/reject`,
      { method: 'POST', body: JSON.stringify({ note }) },
    ),

  myLeaveBalances: (year?: number) => {
    const qs = new URLSearchParams();
    if (year) qs.set('year', String(year));
    return fetchWithErrorHandling<{
      year: number;
      balances: LeaveBalance[];
    }>(`/api/leaves/balances/me?${qs.toString()}`);
  },

  listLeaveBalances: (params: { year?: number; employee_id?: string } = {}) => {
    const qs = new URLSearchParams();
    if (params.year) qs.set('year', String(params.year));
    if (params.employee_id) qs.set('employee_id', params.employee_id);
    return fetchWithErrorHandling<{ year: number; balances: LeaveBalance[] }>(
      `/api/leaves/balances?${qs.toString()}`,
    );
  },

  projectLeaveBalance: (params: {
    leave_type_id: string;
    as_of: string;
    employee_id?: string;
  }) => {
    const qs = new URLSearchParams();
    qs.set('leave_type_id', params.leave_type_id);
    qs.set('as_of', params.as_of);
    if (params.employee_id) qs.set('employee_id', params.employee_id);
    return fetchWithErrorHandling<{
      success: boolean;
      projection: {
        employee_id: string;
        leave_type_id: string;
        leave_type_name?: string;
        as_of: string;
        current_available: number;
        projected_accrual: number;
        planned_leave: number;
        approved_future_leave: number;
        projected_available: number;
        accrual_schedule?: Array<{
          allocation_id: string;
          date: string;
          amount: number;
          frequency: string;
        }>;
      };
    }>(`/api/leaves/balances/projection?${qs.toString()}`);
  },

  leaveReportByEmployee: (params: { year?: number; limit?: number; offset?: number } = {}) => {
    const qs = new URLSearchParams();
    if (params.year) qs.set('year', String(params.year));
    qs.set('limit', String(params.limit ?? 50));
    qs.set('offset', String(params.offset ?? 0));
    return fetchWithErrorHandling<{
      year: number;
      total: number;
      limit: number;
      offset: number;
      rows: Array<{
        employee_id: string;
        employee_name: string;
        year: number;
        entitled: number;
        allocated: number;
        accrued: number;
        carried_over: number;
        taken: number;
        remaining: number;
        leave_type_count: number;
      }>;
    }>(`/api/leaves/reports/by-employee?${qs.toString()}`);
  },

  leaveReportByType: (params: { year?: number; limit?: number; offset?: number } = {}) => {
    const qs = new URLSearchParams();
    if (params.year) qs.set('year', String(params.year));
    qs.set('limit', String(params.limit ?? 50));
    qs.set('offset', String(params.offset ?? 0));
    return fetchWithErrorHandling<{
      year: number;
      total: number;
      limit: number;
      offset: number;
      rows: Array<{
        leave_type_id: string;
        leave_type_name: string;
        year: number;
        entitled: number;
        allocated: number;
        accrued: number;
        carried_over: number;
        taken: number;
        remaining: number;
        employee_count: number;
      }>;
    }>(`/api/leaves/reports/by-type?${qs.toString()}`);
  },

  leaveReportBalance: (params: { year?: number; limit?: number; offset?: number } = {}) => {
    const qs = new URLSearchParams();
    if (params.year) qs.set('year', String(params.year));
    qs.set('limit', String(params.limit ?? 50));
    qs.set('offset', String(params.offset ?? 0));
    return fetchWithErrorHandling<{
      year: number;
      total: number;
      limit: number;
      offset: number;
      rows: LeaveBalance[];
    }>(`/api/leaves/reports/balance?${qs.toString()}`);
  },

  // Payroll
  myPayslips: (limit = 24) =>
    fetchWithErrorHandling<{ payslips: Payslip[] }>(
      `/api/payroll/payslips/me?limit=${limit}`,
    ),

  listPayslips: (params: { employee_id?: string; limit?: number; offset?: number } = {}) => {
    const qs = new URLSearchParams();
    if (params.employee_id) qs.set('employee_id', params.employee_id);
    qs.set('limit', String(params.limit ?? 100));
    qs.set('offset', String(params.offset ?? 0));
    return fetchWithErrorHandling<{
      payslips: Payslip[];
      total: number;
      limit: number;
      offset: number;
    }>(`/api/payroll/payslips?${qs.toString()}`);
  },

  getPayslip: (id: string) =>
    fetchWithErrorHandling<{ payslip: Payslip }>(`/api/payroll/payslips/${id}`),

  createPayslip: (data: Partial<Payslip>) =>
    fetchWithErrorHandling<{ success: boolean; payslip: Payslip }>(
      '/api/payroll/payslips',
      { method: 'POST', body: JSON.stringify(data) },
    ),

  // Documents
  myDocuments: () =>
    fetchWithErrorHandling<{ documents: EmployeeDocument[] }>('/api/documents/me'),

  listDocuments: (employeeId?: string) => {
    const qs = new URLSearchParams();
    if (employeeId) qs.set('employee_id', employeeId);
    return fetchWithErrorHandling<{ documents: EmployeeDocument[] }>(
      `/api/documents${qs.toString() ? `?${qs.toString()}` : ''}`,
    );
  },

  createDocument: (data: Partial<EmployeeDocument>) =>
    fetchWithErrorHandling<{ success: boolean; document: EmployeeDocument }>(
      '/api/documents',
      { method: 'POST', body: JSON.stringify(data) },
    ),

  uploadDocument: async (params: {
    file: File;
    title?: string;
    document_type?: string;
    notes?: string;
    employee_id?: string;
  }) => {
    const form = new FormData();
    form.append('file', params.file);
    if (params.title) form.append('title', params.title);
    if (params.document_type) form.append('document_type', params.document_type);
    if (params.notes) form.append('notes', params.notes);
    if (params.employee_id) form.append('employee_id', params.employee_id);
    try {
      const response = await fetch(`${API_BASE_URL}/api/documents/upload`, {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        body: form,
      });
      return handleResponse<{ success: boolean; document: EmployeeDocument }>(response);
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ServerNotRespondingError();
    }
  },

  documentFileUrl: (id: string) => `${API_BASE_URL}/api/documents/${id}/file`,

  deleteDocument: (id: string) =>
    fetchWithErrorHandling<{ success: boolean; message: string }>(
      `/api/documents/${id}`,
      { method: 'DELETE' },
    ),

  // Announcements
  listAnnouncements: (limit = 20) =>
    fetchWithErrorHandling<{ announcements: Announcement[] }>(
      `/api/announcements?limit=${limit}`,
    ),

  getAnnouncement: (id: string) =>
    fetchWithErrorHandling<{ announcement: Announcement }>(
      `/api/announcements/${id}`,
    ),

  createAnnouncement: (data: Partial<Announcement>) =>
    fetchWithErrorHandling<{ success: boolean; announcement: Announcement }>(
      '/api/announcements',
      { method: 'POST', body: JSON.stringify(data) },
    ),

  updateAnnouncement: (id: string, data: Partial<Announcement>) =>
    fetchWithErrorHandling<{ success: boolean; announcement: Announcement }>(
      `/api/announcements/${id}`,
      { method: 'PATCH', body: JSON.stringify(data) },
    ),

  deleteAnnouncement: (id: string) =>
    fetchWithErrorHandling<{ success: boolean; message: string }>(
      `/api/announcements/${id}`,
      { method: 'DELETE' },
    ),
};
