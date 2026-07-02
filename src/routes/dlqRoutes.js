// src/routes/dlqRoutes.js
const express = require('express');
const router = express.Router();
const { getDLQ, reprocessFromDLQ, reprocessAllDLQ } = require('../controllers/dlqController');

router.get('/', getDLQ);
router.post('/reprocess', reprocessFromDLQ);
router.post('/reprocess-all', reprocessAllDLQ);   // Be careful with this

module.exports = router;