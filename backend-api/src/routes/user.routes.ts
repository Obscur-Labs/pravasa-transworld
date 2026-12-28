import { Router } from 'express';
import { asyncRouter } from '../utils/asyncRouter';
import { protect } from '../middleware/auth.middleware';
import { upload, uploadApplicationDoc } from '../middleware/upload.middleware';
import * as apps from '../controllers/user/applications.controller';
import * as notifs from '../controllers/user/notifications.controller';
import * as vault from '../controllers/user/documentVault.controller';
import * as payments from '../controllers/user/payments.controller';
import * as profile from '../controllers/user/profile.controller';
import * as promos from '../controllers/user/promoCodes.controller';
import * as drafts from '../controllers/user/drafts.controller';
import * as parentLink from '../controllers/user/parentLink.controller';
import * as bookings from '../controllers/user/bookings.controller';
import * as chat from '../controllers/user/chat.controller';
import { bookingLimiter, chatFileLimiter, chatTextLimiter, parentLookupLimiter } from '../middleware/rateLimiter';

const router = asyncRouter();
router.use(protect);

// Profile
router.get('/profile', profile.getProfile);
router.put('/profile', profile.updateProfile);
router.post('/profile/photo', upload.single('file'), profile.uploadProfilePhoto);

// Countries (active, for application form, no showOnWebsite filter)
router.get('/countries', apps.getActiveCountries as any);

// Dashboard
router.get('/dashboard', apps.getDashboard);

// Parent applications a child-only order can travel on
router.get('/parent-applications', parentLink.listParentCandidates);
router.post('/parent-applications/lookup', parentLookupLimiter, parentLink.lookupParent);
router.post('/parent-applications/verify', parentLookupLimiter, parentLink.verifyParent);

// Chat with the team
router.route('/chat').get(chat.getChat).post(chatTextLimiter, chat.sendChat);
router.get('/chat/news', chat.getChatNews);
router.post('/chat/seen', chat.markChatSeen);
router.post('/chat/files', chatFileLimiter, uploadApplicationDoc.single('file'), chat.sendChatFile);
router.get('/chat/files/:id', chat.getChatFile);

router.get('/passports', apps.getEndingPassports);

// Applications
router.get('/applications', apps.getApplications);
router.post('/applications', apps.createApplication);
router.get('/applications/:id', apps.getApplication);
router.get('/applications/:id/carry-checklist', apps.downloadCarryChecklist);
router.post('/ocr/passport', upload.single('file'), apps.scanPassport);
router.post('/applications/:id/documents', uploadApplicationDoc.single('file'), apps.uploadDocument);
router.post('/applications/:id/documents/from-vault', apps.addDocumentFromVault);
router.post('/applications/:id/form-answer', apps.answerFilledForm);
router.put('/applications/:id/courier', apps.submitCourierDetails);
router.post('/:kind(applications|bookings)/:id/payment/start', payments.startPayment);
// Optional screenshot of the payment rides along as a multipart file.
router.post('/:kind(applications|bookings)/:id/payment/submit', upload.single('screenshot'), payments.submitPayment);
// Earlier UPI-only paths, kept so a site built before bank transfer keeps working.
router.post('/:kind(applications)/:id/payment/upi', payments.startPayment);
router.post('/:kind(applications)/:id/payment/upi/submit', payments.submitPayment);

// Flights, hotels, insurance and tours
router.route('/bookings').get(bookings.getBookings).post(bookingLimiter, bookings.createBooking);
router.get('/bookings/:id', bookings.getBooking);
router.post('/bookings/:id/offer', bookings.answerOffer);
router.get('/bookings/:id/files/:file', bookings.getBookingFile);

// Saved apply-flow progress
router.get('/agent-account', apps.getAgentAccount);
router.get('/drafts', drafts.getDrafts);
router.get('/drafts/:id', drafts.getDraft);
router.post('/drafts', drafts.createDraft);
router.put('/drafts/:id', drafts.updateDraft);
router.delete('/drafts/:id', drafts.deleteDraft);

// Document Vault
router.get('/vault', vault.getVaultDocuments);
router.get('/vault/:id/url', vault.getVaultDocumentUrl);   // signed view URL
router.post('/vault', upload.single('file'), vault.uploadVaultDocument);
router.delete('/vault/:id', vault.deleteVaultDocument);

// Promo Codes
router.post('/promo/validate', promos.validatePromoCode);

// Payment History
router.get('/payments', payments.getUserPayments);
router.get('/payments/:id/receipt', payments.downloadReceipt);

// Notifications
router.get('/notifications', notifs.getNotifications);
router.put('/notifications/read-all', notifs.markAllRead);
router.put('/notifications/:id/read', notifs.markAsRead);
router.delete('/notifications/all', notifs.deleteAllNotifications);
router.delete('/notifications/:id', notifs.deleteNotification);

export default router;
