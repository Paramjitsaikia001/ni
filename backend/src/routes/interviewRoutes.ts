import { Router } from 'express';
import { protect } from '../middlewares/authMiddleware';
import { 
  getAllInterviewResult,
  startInterview,
} from '../controllers/interviewController';

const router: Router = Router();

/**
 * @route   POST /api/interview/start
 * @desc    Initialize the interview and get the 1st AI question
 * @access  Public (Candidate)
 */
router.post('/start', protect, startInterview);
router.get('/:id', protect, getAllInterviewResult);

export default router;
