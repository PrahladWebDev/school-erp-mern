'use strict';
const router = require('express').Router();
const { library: ctrl } = require('../controllers/operationsController');
const { protect, restrictTo, schoolBoundary } = require('../middleware/authMiddleware');

const admin = restrictTo('super_admin', 'school_admin', 'librarian');
router.use(protect, schoolBoundary);
router.get('/books', ctrl.books);
router.post('/books', admin, ctrl.createBook);
router.put('/books/:id', admin, ctrl.updateBook);
router.delete('/books/:id', admin, ctrl.removeBook);
router.get('/issues', ctrl.issues); // everyone else sees only their own
router.post('/issues', admin, ctrl.issue);
router.post('/issues/remind', admin, ctrl.remind);
router.post('/issues/:id/return', admin, ctrl.returnBook);
router.post('/issues/:id/pay-fine', admin, ctrl.payFine);

module.exports = router;
