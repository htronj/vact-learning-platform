import { createRoute, OpenAPIHono } from '@hono/zod-openapi';
import {
  problemDetailsSchema,
  studentDashboardResponseSchema,
} from '@vact/contracts';
import type { SupabaseBindings } from '../../infrastructure/preview-examples';
import { readStudentDashboard } from '../../infrastructure/student-dashboard';
import type { SupabaseJwtBindings } from '../../infrastructure/supabase-jwt';
import { requireBearer } from '../../middleware/require-bearer';
import { requireRole } from '../../middleware/require-role';

type DashboardEnv = {
  Bindings: SupabaseBindings & SupabaseJwtBindings;
  Variables: { requestId: string; userId: string; accessToken: string };
};

export const dashboardRoutes = new OpenAPIHono<DashboardEnv>();

dashboardRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/api/v1/analytics/dashboard',
    summary: 'Read the caller student learning dashboard',
    middleware: [
      requireBearer,
      requireRole('Student', 'Teacher', 'Admin'),
    ] as const,
    security: [{ bearerAuth: [] }],
    responses: {
      200: {
        description: 'Owner-scoped learning dashboard metrics',
        content: {
          'application/json': { schema: studentDashboardResponseSchema },
        },
      },
      401: {
        description: 'Missing or invalid access token',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      403: {
        description: 'Assigned role required',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      503: {
        description: 'Analytics temporarily unavailable',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
    },
  }),
  async (c) => {
    c.header('Cache-Control', 'no-store');
    const outcome = await readStudentDashboard(c.env, c.var.accessToken);
    if (!outcome.ok) {
      if (outcome.kind === 'forbidden') {
        return c.json(
          {
            title: 'Assigned role required',
            status: 403,
            code: 'FORBIDDEN',
            requestId: c.var.requestId,
          },
          403,
          {
            'Content-Type': 'application/problem+json',
            'Cache-Control': 'no-store',
          },
        );
      }
      console.error('Dashboard read failed', {
        code: 'ANALYTICS_UNAVAILABLE',
        requestId: c.var.requestId,
      });
      return c.json(
        {
          title: 'Analytics temporarily unavailable',
          status: 503,
          code: 'ANALYTICS_UNAVAILABLE',
          requestId: c.var.requestId,
        },
        503,
        {
          'Content-Type': 'application/problem+json',
          'Cache-Control': 'no-store',
        },
      );
    }

    return c.json(outcome.data, 200);
  },
);
