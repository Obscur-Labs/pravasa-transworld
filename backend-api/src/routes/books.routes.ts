import { asyncRouter } from '../utils/asyncRouter';
import { upload } from '../middleware/upload.middleware';
import * as books from '../controllers/admin/books.controller';

// Mounted at /admin/books behind requireModule('accounts').
const router = asyncRouter();

router.get('/', books.getOverview);
router.post('/companies', books.createCompany);
router.post('/companies/pick', books.pickCompany);
router.put('/company', books.updateCompany);
router.route('/ledgers').get(books.getLedgers).post(books.createLedger);
router.route('/ledgers/:id').get(books.getLedger).put(books.updateLedger);
router.route('/entries').get(books.getEntries).post(books.createEntry);
router.get('/entries/:id', books.getEntry);
router.post('/entries/:id/cancel', books.cancelEntry);
router.route('/entries/:id/paper').get(books.getPaper).post(upload.single('file'), books.addPaper);
router.get('/form', books.getForm);
router.get('/draft/:no', books.getDraft);
router.get('/costs/:no', books.getCosts);
router.get('/statements', books.getStatements);
router.get('/gst', books.getGst);
router.get('/files', books.getFiles);

export default router;
