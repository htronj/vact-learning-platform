import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import {
  analyticsPeriodSchema,
  problemDetailsSchema,
  studentAnalyticsChartsResponseSchema,
  studentDashboardResponseSchema,
} from '@vact/contracts';
import type { SupabaseBindings } from '../../infrastructure/preview-examples';
import { readStudentAnalyticsCharts } from '../../infrastructure/student-charts';
import { readStudentDashboard } from '../../infrastructure/student-dashboard';
import type { SupabaseJwtBindings } from '../../infrastructure/supabase-jwt';
import { requireBearer } from '../../middleware/require-bearer';
import { requireRole } from '../../middleware/require-role';

type DashboardEnv = {
  Bindings: SupabaseBindings & SupabaseJwtBindings;
  Variables: { requestId: string; userId: string; accessToken: string };
};

export const dashboardRoutes = new OpenAPIHono<DashboardEnv>({
  defaultHook: (result, c) => {
    if (!result.success) {
      return c.json(
        {
          title: 'Invalid analytics query',
          status: 400,
          code: 'INVALID_ANALYTICS_QUERY',
          requestId: c.var.requestId,
        },
        400,
        {
          'Content-Type': 'application/problem+json',
          'Cache-Control': 'no-store',
        },
      );
    }
  },
});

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

dashboardRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/api/v1/analytics/charts',
    summary: 'Read time-series analytics charts for the caller student',
    middleware: [
      requireBearer,
      requireRole('Student', 'Teacher', 'Admin'),
    ] as const,
    security: [{ bearerAuth: [] }],
    request: {
      query: z.object({
        period: analyticsPeriodSchema.default('month'),
      }),
    },
    responses: {
      200: {
        description: 'Owner-scoped score and question-count time series',
        content: {
          'application/json': { schema: studentAnalyticsChartsResponseSchema },
        },
      },
      400: {
        description: 'Invalid query parameter',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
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
    const { period } = c.req.valid('query');
    const outcome = await readStudentAnalyticsCharts(
      c.env,
      c.var.accessToken,
      period,
    );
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
      console.error('Analytics charts read failed', {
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
