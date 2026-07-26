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
}

export interface Employee {
  id: string;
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
  reason?: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled' | string;
  approver_id?: string | null;
  approver_note?: string | null;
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
      id: number | null;
      name: string;
      logo_url: string | null;
      logo: string | null;
      email?: string;
      phone?: string;
      website?: string;
    }>('/api/company'),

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
  listLeaveTypes: () =>
    fetchWithErrorHandling<{ leave_types: LeaveType[] }>('/api/leaves/types'),

  createLeaveType: (data: Partial<LeaveType>) =>
    fetchWithErrorHandling<{ success: boolean; leave_type: LeaveType }>(
      '/api/leaves/types',
      { method: 'POST', body: JSON.stringify(data) },
    ),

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
  }) =>
    fetchWithErrorHandling<{ success: boolean; leave_request: LeaveRequest }>(
      '/api/leaves/requests',
      { method: 'POST', body: JSON.stringify(data) },
    ),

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
      balances: Array<{
        leave_type_id: string;
        leave_type_name: string;
        entitled: number;
        taken: number;
        remaining: number;
      }>;
    }>(`/api/leaves/balances/me?${qs.toString()}`);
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
