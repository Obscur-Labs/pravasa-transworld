import axios from 'axios';
import { toast } from '@/components/ui/use-toast';

const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api',
});

api.interceptors.request.use((config) => {
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('adminToken');
    if (token) config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (typeof window !== 'undefined') {
      // Signed out, disabled, or password reset elsewhere: back to the login screen.
      if (err.response?.status === 401 && !err.config?.url?.includes('/auth/admin/login')) {
        localStorage.removeItem('adminToken');
        localStorage.removeItem('admin-auth-storage');
        window.location.href = '/login';
      }
      // Permission denials explain themselves, whichever page triggered them.
      if (err.response?.status === 403) {
        toast({ title: 'Not allowed', description: err.response.data?.message || 'You do not have permission for this.', variant: 'destructive' });
      }
    }
    return Promise.reject(err);
  }
);

export default api;

// Auth
export const verifyAdminTwoFactor = (data: { challenge: string; code: string }) => api.post('/auth/admin/2fa', data);
export const getAdminInvite = (token: string) => api.get(`/auth/admin/invite/${token}`);
export const acceptAdminInvite = (data: { token: string; password: string }) => api.post('/auth/admin/accept-invite', data);
export const startTwoFactorSetup = () => api.post('/admin/profile/2fa/setup');
export const enableTwoFactor = (code: string) => api.post('/admin/profile/2fa/enable', { code });
export const regenerateRecoveryCodes = (code: string) => api.post('/admin/profile/2fa/recovery-codes', { code });
export const disableTwoFactor = (code: string) => api.post('/admin/profile/2fa/disable', { code });
export const getTeamSettings = () => api.get('/admin/team/settings');
export const updateTeamSettings = (data: { enforceTwoFactor: boolean }) => api.put('/admin/team/settings', data);
export const inviteTeamMember = (data: Record<string, unknown>) => api.post('/admin/team/invite', data);
export const resendTeamInvite = (id: string) => api.post(`/admin/team/members/${id}/resend-invite`);
export const resetMemberTwoFactor = (id: string) => api.post(`/admin/team/members/${id}/reset-2fa`);
export const remindTeamMember = (id: string) => api.post(`/admin/team/members/${id}/remind`);
type ReportRange = { from: string; to: string };
export const getRevenueReport = (params: ReportRange) => api.get('/admin/reports/revenue', { params });
export const getGstRegister = (params: ReportRange) => api.get('/admin/reports/gst', { params });
export const downloadGstRegisterCsv = (params: ReportRange) => api.get('/admin/reports/gst.csv', { params, responseType: 'blob' });
export const getWorkReport = (params: ReportRange) => api.get('/admin/reports/work', { params });
export const getAgentReport = (params: ReportRange) => api.get('/admin/reports/agents', { params });
export const getSlaReport = (params: ReportRange) => api.get('/admin/reports/sla', { params });
export const getInquiryAssignees = () => api.get('/admin/inquiries/assignees');
export const getApplicationAssignees = () => api.get('/admin/applications/assignees');
export const exportApplicationsCsv = (params: object) => api.get('/admin/applications/export.csv', { params, responseType: 'blob' });
export const bulkAssignApplications = (ids: string[], assignee: string | null) => api.post('/admin/applications/bulk/assign', { ids, assignee });
export const bulkUpdateApplicationStatus = (data: { ids: string[]; status: string; note?: string; notify: boolean }) =>
  api.post('/admin/applications/bulk/status', data);
export const flagPaymentMismatch = (id: string, data: { receivedAmount: number; note?: string; bankCreditDate?: string }) =>
  api.put(`/admin/payments/${id}/mismatch`, data);
export const adminLogin = (data: { username: string; password: string }) =>
  api.post('/auth/admin/login', data);

// Profile
export const getAdminProfile = () => api.get('/admin/profile');
export const updateAdminProfile = (data: { name: string; phone: string; email: string }) => api.put('/admin/profile', data);
export const changeOwnPassword = (data: { currentPassword: string; newPassword: string }) => api.put('/admin/profile/password', data);

// Team & Roles (admins only)
export const getTeamRoles = () => api.get('/admin/team/roles');
export const deleteTeamRole = (id: string) => api.delete(`/admin/team/roles/${id}`);
export const getTeamMembers = () => api.get('/admin/team/members');
export const getTeamMember = (id: string) => api.get(`/admin/team/members/${id}`);
export const createTeamMember = (data: Record<string, unknown>) => api.post('/admin/team/members', data);
export const updateTeamMember = (id: string, data: Record<string, unknown>) => api.put(`/admin/team/members/${id}`, data);
export const deleteTeamMember = (id: string) => api.delete(`/admin/team/members/${id}`);
export const getTeamSignIns = (params: { admin?: string; result?: string; days?: number }) => api.get('/admin/team/sign-ins', { params });

// Sidebar unread counts (only for modules this member can see)
export const getBadges = () => api.get('/admin/badges');

// Dashboard
export const getDashboardStats = () => api.get('/admin/dashboard');

// Countries
export const getCountries = () => api.get('/admin/countries');
export const getCountry = (id: string) => api.get(`/admin/countries/${id}`);
export const createCountry = (data: object) => api.post('/admin/countries', data);
export const updateCountry = (id: string, data: object) => api.put(`/admin/countries/${id}`, data);
export const deleteCountry = (id: string) => api.delete(`/admin/countries/${id}`);
export const toggleCountry = (id: string) => api.patch(`/admin/countries/${id}/toggle`);
export const toggleCountryWebsite = (id: string) => api.patch(`/admin/countries/${id}/toggle-website`);
export const updateCountryWebContent = (id: string, data: object) => api.put(`/admin/countries/${id}/web-content`, data);
export const getCountryGuide = (id: string) => api.get(`/admin/countries/${id}/guide`);
export const updateCountryGuide = (id: string, part: string, value: unknown) => api.put(`/admin/countries/${id}/guide/${part}`, { value });
export const uploadCountryImage = (id: string, formData: FormData) =>
  api.post(`/admin/countries/${id}/images`, formData, { headers: { 'Content-Type': 'multipart/form-data' } });
export const removeCountryImage = (id: string, imageUrl: string) =>
  api.delete(`/admin/countries/${id}/images`, { data: { imageUrl } });

// Visa Types
export const getVisaTypes = (countryId?: string) =>
  api.get('/admin/visa-types', { params: { country: countryId } });
export const getVisaType = (id: string) => api.get(`/admin/visa-types/${id}`);
export const createVisaType = (data: object) => api.post('/admin/visa-types', data);
export const updateVisaType = (id: string, data: object) => api.put(`/admin/visa-types/${id}`, data);
export const deleteVisaType = (id: string) => api.delete(`/admin/visa-types/${id}`);
export const toggleVisaType = (id: string) => api.patch(`/admin/visa-types/${id}/toggle`);
/** `ids` is one country's visa types in display order; index becomes their `order`. */
export const getB2bAgents = () => api.get('/admin/visa-types/b2b-agents');
export const reorderVisaTypes = (ids: string[]) => api.put('/admin/visa-types/reorder', { ids });
export const uploadVisaDownload = (formData: FormData) =>
  api.post('/admin/visa-types/downloads', formData, { headers: { 'Content-Type': 'multipart/form-data' } });

// Form Presets
export const getFormPresets = () => api.get('/admin/form-presets');
export const createFormPreset = (data: object) => api.post('/admin/form-presets', data);
export const updateFormPreset = (id: string, data: object) => api.put(`/admin/form-presets/${id}`, data);
export const deleteFormPreset = (id: string) => api.delete(`/admin/form-presets/${id}`);

// Terms Presets
export const getTermPresets = () => api.get('/admin/term-presets');
export const createTermPreset = (data: object) => api.post('/admin/term-presets', data);
export const updateTermPreset = (id: string, data: object) => api.put(`/admin/term-presets/${id}`, data);
export const deleteTermPreset = (id: string) => api.delete(`/admin/term-presets/${id}`);

// Visa Config
export const getVisaConfig = () => api.get('/admin/visa-config');
export const createVisaConfigOption = (data: object) => api.post('/admin/visa-config', data);
export const updateVisaConfigOption = (id: string, data: object) => api.put(`/admin/visa-config/${id}`, data);
export const deleteVisaConfigOption = (id: string) => api.delete(`/admin/visa-config/${id}`);

// Receipt Config
export const getReceiptConfig = () => api.get('/admin/receipt-config');
export const updateReceiptConfig = (data: object) => api.put('/admin/receipt-config', data);
export const updateBusinessHours = (schedule: object[]) => api.put('/admin/receipt-config/hours', { schedule });
export const updateBranding = (data: object) => api.put('/admin/receipt-config/branding', data);
export const uploadBrandLogo = (formData: FormData) =>
  api.post('/admin/receipt-config/logo', formData, { headers: { 'Content-Type': 'multipart/form-data' } });
export const downloadDemoReceipt = () => api.get('/admin/receipt-config/demo', { responseType: 'blob' });

// Embassy Mail
export const getEmbassyMailConfig = () => api.get('/admin/embassy-mail-config');
export const updateEmbassyMailConfig = (data: object) => api.put('/admin/embassy-mail-config', data);
/** The saved format filled in with one application's data, plus its attachable docs and send history. */
export const getEmbassyMailDraft = (id: string) => api.get(`/admin/applications/${id}/embassy-mail`);
export const sendEmbassyMail = (
  id: string,
  data: { to: string; cc?: string; subject: string; body: string; documentIds: string[] },
) => api.post(`/admin/applications/${id}/embassy-mail`, data);

// Activity Logs
export const getActivityLogs = (params: { admin?: string; module?: string; action?: string; search?: string } = {}) => api.get('/admin/activity-logs', { params });
export const exportActivityLogsCsv = (params: { admin?: string; module?: string; action?: string; search?: string } = {}) =>
  api.get('/admin/activity-logs/export.csv', { params, responseType: 'blob' });

// Trash
export const getTrash = () => api.get('/admin/trash');
export const restoreTrashItem = (id: string) => api.put(`/admin/trash/${id}/restore`);
export const deleteTrashItem = (id: string, confirm: string) => api.delete(`/admin/trash/${id}`, { data: { confirm } });
export const emptyTrash = (confirm: string) => api.delete('/admin/trash', { data: { confirm } });

// Applications
export const getApplications = (params?: object) => api.get('/admin/applications', { params });
export const getApplication = (id: string) => api.get(`/admin/applications/${id}`);
export const updateStatus = (id: string, data: object) => api.put(`/admin/applications/${id}/status`, data);
export const reviewDocument = (id: string, data: object) => api.put(`/admin/applications/${id}/document-review`, data);
export const approveAllDocuments = (id: string) => api.put(`/admin/applications/${id}/approve-documents`);
export const downloadApplicationDocumentsZip = (id: string) =>
  api.get(`/admin/applications/${id}/documents/zip`, { responseType: 'blob' });
export const downloadApplicationReceipt = (id: string, payment: string) =>
  api.get(`/admin/applications/${id}/receipt`, { params: { payment }, responseType: 'blob' });
export const downloadBookingReceipt = (id: string, payment: string) => api.get(`/admin/bookings/${id}/receipt`, { params: { payment }, responseType: 'blob' });
export const sendFilledForm = (id: string, formData: FormData) =>
  api.post(`/admin/applications/${id}/filled-form`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
export const uploadVisaFile = (id: string, formData: FormData) =>
  api.post(`/admin/applications/${id}/visa-file`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
/** Money works the same on an application and on a travel booking. */
export type MoneyKind = 'applications' | 'bookings';
export const recordMoney = (kind: MoneyKind, id: string, data: { kind: 'in' | 'back'; amount: number; method: string; reference: string; note: string; version: number }) =>
  api.post(`/admin/${kind}/${id}/money`, data);
export const getMoney = (kind: MoneyKind, id: string) => api.get(`/admin/payments/of/${kind}/${id}`);
/** `discount` in rupees, or a promo `code` that counts it. */
export const setDiscount = (kind: MoneyKind, id: string, data: { discount?: number; code?: string; note: string; version: number }) =>
  api.put(`/admin/${kind}/${id}/discount`, data);
export const requestCourier = (id: string, data: { requested: boolean; instructions?: string; address?: string }) =>
  api.put(`/admin/applications/${id}/courier`, data);
export const markCourierReceived = (id: string) =>
  api.put(`/admin/applications/${id}/courier/received`);
export const deleteApplication = (id: string) => api.delete(`/admin/applications/${id}`);
export const updateVfsAppointment = (id: string, data: FormData) => api.put(`/admin/applications/${id}/vfs-appointment`, data);
export const downloadCarryChecklist = (id: string) =>
  api.get(`/admin/applications/${id}/carry-checklist`, { responseType: 'blob' });
export const updateTravellerSubmission = (id: string, key: string, data: object) =>
  api.put(`/admin/applications/${id}/travellers/${key}/submission`, data);
export const requestAdditionalDocs = (id: string, data: object) => api.post(`/admin/applications/${id}/additional-docs`, data);
export const markAdditionalDocsSubmitted = (id: string, data: object) =>
  api.put(`/admin/applications/${id}/additional-docs/submitted`, data);
export const updateDispatch = (id: string, data: object) => api.put(`/admin/applications/${id}/dispatch`, data);
export const updateParentLink = (id: string, data: object) => api.put(`/admin/applications/${id}/parent-link`, data);
export const updateEmbassyReference = (id: string, reference: string) => api.put(`/admin/applications/${id}/embassy-reference`, { reference });

// AI content writer
export const generateAiContent = (data: { purpose: string; context: Record<string, unknown>; currentText?: string; countryId?: string }) =>
  api.post('/admin/ai/generate', data);

// Payments

// Flights, hotels, insurance and tours that customers asked for
export const getBookings = () => api.get('/admin/bookings');
export const getBooking = (id: string) => api.get(`/admin/bookings/${id}`);
export const createBooking = (data: object) => api.post('/admin/bookings', data);
export const getBookingAssignees = () => api.get('/admin/bookings/assignees');
export const sendBookingOffer = (id: string, data: FormData) => api.post(`/admin/bookings/${id}/offer`, data, { headers: { 'Content-Type': 'multipart/form-data' } });
export const sendBookingFiles = (id: string, data: FormData) => api.post(`/admin/bookings/${id}/files`, data, { headers: { 'Content-Type': 'multipart/form-data' } });
export const getBookingFile = (id: string, file: string) => api.get(`/admin/bookings/${id}/files/${file}`);
export const removeBookingFile = (id: string, file: string) => api.delete(`/admin/bookings/${id}/files/${file}`);
export const assignBooking = (id: string, assignee: string) => api.put(`/admin/bookings/${id}/assign`, { assignee });
export const closeBooking = (id: string, data: { reason?: string; reopen?: boolean }) => api.put(`/admin/bookings/${id}/close`, data);
export const deleteBooking = (id: string) => api.delete(`/admin/bookings/${id}`);
export const bookingFromInquiry = (id: string, email: string) => api.post(`/admin/inquiries/inquiry/${id}/booking`, { email });

// Ready tours
export const getTours = () => api.get('/admin/tours');
export const saveTour = (id: string | null, data: object) => (id ? api.put(`/admin/tours/${id}`, data) : api.post('/admin/tours', data));
export const showTour = (id: string, live: boolean) => api.patch(`/admin/tours/${id}/live`, { live });
export const uploadTourPhoto = (id: string, photo: File) => {
  const data = new FormData();
  data.append('photo', photo);
  return api.post(`/admin/tours/${id}/photo`, data, { headers: { 'Content-Type': 'multipart/form-data' } });
};
export const deleteTour = (id: string) => api.delete(`/admin/tours/${id}`);
export const getTourRules = () => api.get('/admin/tour-rules');
export const saveTourRules = (data: object) => api.put('/admin/tour-rules', data);

export const getPaymentBook = (month: string) => api.get('/admin/payments', { params: { month } });
export const cancelPayment = (id: string, reason: string) => api.put(`/admin/payments/${id}/cancel`, { reason });
export const getPendingPayments = (tab = 'pending') => api.get('/admin/payments/pending', { params: { tab } });
export const approvePayment = (id: string, note?: string, received?: { receivedAmount?: number; bankCreditDate?: string }) =>
  api.put(`/admin/payments/${id}/approve`, { note, ...received });
export const rejectPayment = (id: string, reason: string) => api.put(`/admin/payments/${id}/reject`, { reason });
export const getPaymentConfig = () => api.get('/admin/payment-config');
export const updatePaymentConfig = (data: object) => api.put('/admin/payment-config', data);

// Users
export const getUsers = () => api.get('/admin/users');
export const exportUsersCsv = () => api.get('/admin/users/export.csv', { responseType: 'blob' });
export const createUser = (data: object) => api.post('/admin/users', data);
export const updateUser = (userId: string, data: object) => api.put(`/admin/users/${userId}`, data);
export const deleteUser = (userId: string) => api.delete(`/admin/users/${userId}`);
export const getUserApplications = (userId: string) => api.get(`/admin/users/${userId}/applications`);
export const getUserVaultDocuments = (userId: string) => api.get(`/admin/users/${userId}/vault`);
export const downloadUserVaultZip = (userId: string) =>
  api.get(`/admin/users/${userId}/vault/zip`, { responseType: 'blob' });
export const toggleUserPromoApplicable = (userId: string) =>
  api.patch(`/admin/users/${userId}/promo-applicable`);

// Promo Codes
export const getPromoCodes = () => api.get('/admin/promo-codes');
export const createPromoCode = (data: object) => api.post('/admin/promo-codes', data);
export const updatePromoCode = (id: string, data: object) => api.put(`/admin/promo-codes/${id}`, data);
export const deletePromoCode = (id: string) => api.delete(`/admin/promo-codes/${id}`);
export const togglePromoActive = (id: string) => api.patch(`/admin/promo-codes/${id}/toggle`);
export const togglePromoWebsite = (id: string) => api.patch(`/admin/promo-codes/${id}/toggle-website`);
export const getPromoHistory = (id: string) => api.get(`/admin/promo-codes/${id}/history`);

// Contact Leads
export const getLeads = () => api.get('/admin/leads');
export const markLeadRead = (id: string) => api.patch(`/admin/leads/${id}/read`);
export const deleteLead = (id: string) => api.delete(`/admin/leads/${id}`);
export const getServiceInquiries = () => api.get('/admin/inquiries');
export const markServiceInquiryRead = (id: string) => api.patch(`/admin/inquiries/${id}/read`);
export const deleteServiceInquiry = (id: string) => api.delete(`/admin/inquiries/${id}`);
export const setInquiryStatus = (kind: 'lead' | 'inquiry', id: string, status: string) =>
  api.patch(`/admin/inquiry-status/${kind}/${id}`, { status });
export const getReplyTemplates = () => api.get('/admin/inquiries/reply-templates');
export const saveReplyTemplates = (templates: { title: string; body: string }[]) =>
  api.put('/admin/inquiries/reply-templates', { templates });
export const sendInquiryReply = (kind: 'lead' | 'inquiry', id: string, data: { body: string; channel: string; markAwaiting: boolean }) =>
  api.post(`/admin/inquiries/${kind}/${id}/replies`, data);
export const assignInquiry = (kind: 'lead' | 'inquiry', id: string, assignee: string | null) =>
  api.patch(`/admin/inquiries/${kind}/${id}/assign`, { assignee });
export const convertInquiry = (kind: 'lead' | 'inquiry', id: string, data: { visaTypeId: string; adults: number; children: number; travelDate: string; notify: boolean }) =>
  api.post(`/admin/inquiries/${kind}/${id}/convert`, data);

// Chat with customers
export const getChats = () => api.get('/admin/chats');
export const getChat = (userId: string, after?: string) => api.get(`/admin/chats/${userId}`, { params: { after } });
export const sendChatText = (userId: string, text: string, note: boolean) => api.post(`/admin/chats/${userId}/messages`, { text, note });
export const sendChatFile = (userId: string, file: File) => {
  const form = new FormData();
  form.append('file', file);
  return api.post(`/admin/chats/${userId}/files`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
};
export const getChatFileUrl = (userId: string, id: string) => api.get(`/admin/chats/${userId}/files/${id}`);
export const markChatAnswered = (userId: string, at: string) => api.post(`/admin/chats/${userId}/answered`, { at });

// Passports that end soon
export const getPassports = () => api.get('/admin/passports');
export const remindPassport = (userId: string, id: string) => api.post(`/admin/passports/${userId}/${id}/remind`);

// Notifications
export const getAdminNotifications = (before?: string) => api.get('/admin/notifications', { params: { before } });
export const markAdminNotificationRead = (id: string) => api.put(`/admin/notifications/${id}/read`);
export const markAllAdminNotificationsRead = () => api.put('/admin/notifications/read-all');
export const deleteAdminNotification = (id: string) => api.delete(`/admin/notifications/${id}`);
export const deleteAllAdminNotifications = () => api.delete('/admin/notifications/all');
export const getNotificationPreferences = () => api.get('/admin/notifications/preferences');
export const updateNotificationPreferences = (muted: string[]) => api.put('/admin/notifications/preferences', { muted });
export const getApplicationNotes = (id: string) => api.get(`/admin/applications/${id}/notes`);
export const addApplicationNote = (id: string, data: { text: string; mentions: string[] }) => api.post(`/admin/applications/${id}/notes`, data);

// Accounts
export const getBooks = () => api.get('/admin/books');
export const addBooksCompany = (data: object) => api.post('/admin/books/companies', data);
export const pickBooksCompany = (id: string) => api.post('/admin/books/companies/pick', { id });
export const updateBooksCompany = (data: object) => api.put('/admin/books/company', data);
export const getBooksForm = () => api.get('/admin/books/form');
export const getBooksDraft = (no: string) => api.get(`/admin/books/draft/${encodeURIComponent(no)}`);
export const getBooksCosts = (no: string) => api.get(`/admin/books/costs/${encodeURIComponent(no)}`);
export const getBooksLedgers = () => api.get('/admin/books/ledgers');
export const getBooksLedger = (id: string, params: { from?: string; to?: string }) => api.get(`/admin/books/ledgers/${id}`, { params });
export const saveBooksLedger = (id: string, data: object) => (id ? api.put(`/admin/books/ledgers/${id}`, data) : api.post('/admin/books/ledgers', data));
export const getBooksEntries = (month: string) => api.get('/admin/books/entries', { params: { month } });
export const getBooksEntry = (id: string) => api.get(`/admin/books/entries/${id}`);
export const addBooksEntry = (data: object) => api.post('/admin/books/entries', data);
export const cancelBooksEntry = (id: string, reason: string) => api.post(`/admin/books/entries/${id}/cancel`, { reason });
export const getBooksPaper = (id: string) => api.get(`/admin/books/entries/${id}/paper`);
export const addBooksPaper = (id: string, file: File) => {
  const data = new FormData();
  data.append('file', file);
  return api.post(`/admin/books/entries/${id}/paper`, data, { headers: { 'Content-Type': 'multipart/form-data' } });
};
export const getBooksStatements = (params: { from: string; to: string }) => api.get('/admin/books/statements', { params });
export const getBooksGst = (month: string) => api.get('/admin/books/gst', { params: { month } });
export const getBooksFiles = (params: { from: string; to: string }) => api.get('/admin/books/files', { params });

// B2B agents
export const payAgent = (id: string, data: object) => api.post(`/admin/agents/${id}/payouts`, data);
export const setApplicationAgent = (id: string, agent: string) => api.put(`/admin/applications/${id}/agent`, { agent: agent || null });
export const getAgents = () => api.get('/admin/agents');
export const createAgent = (data: object) => api.post('/admin/agents', data);
export const updateAgent = (id: string, data: object) => api.put(`/admin/agents/${id}`, data);
export const getAgentStatement = (id: string, params: { from?: string; to?: string }) => api.get(`/admin/agents/${id}/statement`, { params });
export const exportAgentStatement = (id: string, params: { from?: string; to?: string }) =>
  api.get(`/admin/agents/${id}/statement.csv`, { params, responseType: 'blob' });
export const emailAgentStatement = (id: string, data: { from?: string; to?: string }) => api.post(`/admin/agents/${id}/statement/email`, data);
export const recordAgentPayment = (id: string, data: object) => api.post(`/admin/agents/${id}/payments`, data);
export const postAgentCommission = (month: string) => api.post('/admin/agents/commission', { month });
