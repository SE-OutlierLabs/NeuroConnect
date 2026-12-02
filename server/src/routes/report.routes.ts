import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import {
  requireAuth,
  requireVerifiedEmail,
} from '../middleware/auth.js';

const router = Router();

const reportSchema = z.object({
  reason: z.string().trim().min(5).max(500),
});

// POST /api/messages/:messageId/report
router.post(
  '/messages/:messageId/report',
  requireAuth,
  requireVerifiedEmail,
  async (req, res) => {
    const messageId = Number(req.params.messageId);

    if (!Number.isInteger(messageId) || messageId <= 0) {
      return res.status(400).json({ error: 'Invalid message ID' });
    }

    const parsed = reportSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() });
    }

    const reporterId = req.session.userId!;

    const message = await prisma.message.findUnique({
      where: { message_id: messageId },
      include: {
        match: {
          select: {
            mentee_id: true,
            mentor_id: true,
          },
        },
      },
    });

    // Do not reveal whether a message exists to non-participants.
    if (
      !message ||
      message.is_hidden ||
      (message.match.mentee_id !== reporterId &&
        message.match.mentor_id !== reporterId)
    ) {
      return res.status(404).json({ error: 'Message not found' });
    }

    if (message.sender_id === reporterId) {
      return res.status(400).json({
        error: 'You cannot report your own message',
      });
    }

    const existingReport = await prisma.report.findFirst({
      where: {
        message_id: messageId,
        reported_by: reporterId,
        status: { in: ['open', 'under_review'] },
      },
    });

    if (existingReport) {
      return res.status(409).json({
        error: 'You already reported this message',
      });
    }

    try {
      const report = await prisma.report.create({
        data: {
          message_id: messageId,
          reported_by: reporterId,
          reason: parsed.data.reason,
        },
      });

      return res.status(201).json({
        message: 'Report submitted successfully',
        report,
      });
    } catch (error) {
      // Handles simultaneous duplicate submissions as well.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        return res.status(409).json({
          error: 'You already reported this message',
        });
      }

      console.error('Failed to submit message report:', error);

      return res.status(500).json({
        error: 'Failed to submit report',
      });
    }
  }
);

export default router;