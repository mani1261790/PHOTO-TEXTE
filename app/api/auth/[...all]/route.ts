import { guardAuthRequest } from '@/lib/auth/rate-limit';
import { NextRequest } from 'next/server';

import { createAuth } from '@/lib/auth/better-auth';

async function handler(request: NextRequest): Promise<Response> {
  const denied = await guardAuthRequest(request);
  if (denied) return denied;
  const auth = await createAuth();
  const response = await auth.handler(request);
  response.headers.set('cache-control', 'no-store');
  response.headers.set('referrer-policy', 'no-referrer');
  return response;
}

export const GET = handler;
export const POST = handler;
export const PATCH = handler;
export const PUT = handler;
export const DELETE = handler;
