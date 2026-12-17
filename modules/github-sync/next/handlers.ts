import { NextRequest, NextResponse } from 'next/server';
import { createSyncEngine, GITHUB_SYNC_MAX_PAYLOAD_BYTES } from '../core';
import type { SyncEngine } from '../core';
import type {
  AcquireLocksRequest,
  AdoptAnchorRequest,
  LockStore,
  ReleaseLocksRequest,
  RenewLocksRequest,
  RollbackRequest,
  RunValidationRequest,
  SyncActor,
  SyncProjectConfig,
  SyncPublishRequest,
  SyncPullRequest,
} from '../types';
import { SyncAuthError, SyncHttpError } from '../types';

export interface NextGitHubSyncAdapterOptions {
  verifyActor: (req: NextRequest) => Promise<SyncActor>;
  config?: SyncProjectConfig;
  engine?: SyncEngine;
  lockStore?: LockStore;
  rootDir?: string;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  maxPayloadBytes?: number;
}

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' };

function jsonNoStore(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

function handleRouteError(error: unknown): NextResponse {
  if (error instanceof SyncAuthError || error instanceof SyncHttpError) {
    return jsonNoStore(
      {
        ok: false,
        error: error.message,
        ...(error.code ? { code: error.code } : {}),
        ...(error.details !== undefined ? { details: error.details } : {}),
      },
      error.status,
    );
  }
  if (
    error &&
    typeof error === 'object' &&
    'status' in error &&
    ((error as { status: unknown }).status === 401 ||
      (error as { status: unknown }).status === 403)
  ) {
    const status = (error as { status: 401 | 403 }).status;
    const message =
      error instanceof Error && error.message
        ? error.message
        : status === 401
          ? 'Autenticação necessária.'
          : 'Acesso restrito.';
    return jsonNoStore({ ok: false, error: message }, status);
  }
  return jsonNoStore(
    { ok: false, error: 'Erro interno ao processar a sincronização com o GitHub.' },
    500,
  );
}

async function readJsonPayload<T extends object>(
  req: NextRequest,
  maxBytes: number,
): Promise<T> {
  const contentLengthHeader = req.headers.get('content-length');
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new SyncHttpError(
        413,
        `Payload excede o limite máximo de ${Math.round(maxBytes / 1024)} KiB.`,
        'PAYLOAD_TOO_LARGE',
      );
    }
  }

  let rawText: string;
  try {
    rawText = await req.text();
  } catch {
    throw new SyncHttpError(400, 'Não foi possível ler o corpo da requisição.');
  }

  if (Buffer.byteLength(rawText, 'utf8') > maxBytes) {
    throw new SyncHttpError(
      413,
      `Payload excede o limite máximo de ${Math.round(maxBytes / 1024)} KiB.`,
      'PAYLOAD_TOO_LARGE',
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new SyncHttpError(400, 'Corpo JSON inválido.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new SyncHttpError(400, 'O corpo JSON deve ser um objeto.');
  }

  return parsed as T;
}

export interface NextGitHubSyncHandlers {
  GET_STATUS: (req: NextRequest) => Promise<NextResponse>;
  GET_DIFF: (req: NextRequest) => Promise<NextResponse>;
  GET_FILE_DIFF: (req: NextRequest) => Promise<NextResponse>;
  POST_PUBLISH: (req: NextRequest) => Promise<NextResponse>;
  POST_PULL: (req: NextRequest) => Promise<NextResponse>;
  POST_ANCHOR: (req: NextRequest) => Promise<NextResponse>;
  GET_BACKUPS: (req: NextRequest) => Promise<NextResponse>;
  POST_ROLLBACK: (req: NextRequest) => Promise<NextResponse>;
  GET_LOCKS: (req: NextRequest) => Promise<NextResponse>;
  POST_LOCKS: (req: NextRequest) => Promise<NextResponse>;
  DELETE_LOCKS: (req: NextRequest) => Promise<NextResponse>;
  PATCH_LOCKS: (req: NextRequest) => Promise<NextResponse>;
  GET_VALIDATE: (req: NextRequest) => Promise<NextResponse>;
  POST_VALIDATE: (req: NextRequest) => Promise<NextResponse>;
  DELETE_VALIDATE: (req: NextRequest) => Promise<NextResponse>;
}

export function createNextGitHubSyncHandlers(
  options: NextGitHubSyncAdapterOptions,
): NextGitHubSyncHandlers {
  const engine = options.engine ?? createSyncEngine(options.config);
  const maxPayloadBytes = options.maxPayloadBytes ?? GITHUB_SYNC_MAX_PAYLOAD_BYTES;

  const baseCallOptions = () => ({
    ...(options.rootDir ? { rootDir: options.rootDir } : {}),
    ...(options.env ? { env: options.env } : {}),
    ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
    ...(options.lockStore ? { lockStore: options.lockStore } : {}),
  });

  return {
    async GET_STATUS(req) {
      try {
        await options.verifyActor(req);
        const data = await engine.getStatus(baseCallOptions());
        return jsonNoStore(data);
      } catch (error) {
        return handleRouteError(error);
      }
    },

    async GET_DIFF(req) {
      try {
        await options.verifyActor(req);
        const branch = req.nextUrl.searchParams.get('branch')?.trim() || undefined;
        const data = await engine.computeDiff({
          ...baseCallOptions(),
          ...(branch ? { branch } : {}),
        });
        return jsonNoStore(data);
      } catch (error) {
        return handleRouteError(error);
      }
    },

    async GET_FILE_DIFF(req) {
      try {
        await options.verifyActor(req);
        const relPath = req.nextUrl.searchParams.get('path')?.trim() ?? '';
        const branch = req.nextUrl.searchParams.get('branch')?.trim() || undefined;
        if (!relPath) {
          throw new SyncHttpError(400, 'Parâmetro "path" é obrigatório.');
        }
        const data = await engine.computeFileDiff(
          { path: relPath, ...(branch ? { branch } : {}) },
          baseCallOptions(),
        );
        return jsonNoStore(data);
      } catch (error) {
        return handleRouteError(error);
      }
    },

    async POST_PUBLISH(req) {
      try {
        const actor = await options.verifyActor(req);
        const body = await readJsonPayload<SyncPublishRequest>(req, maxPayloadBytes);
        const data = await engine.publish(body, {
          ...baseCallOptions(),
          actorEmail: actor.email,
        });
        return jsonNoStore(data);
      } catch (error) {
        return handleRouteError(error);
      }
    },

    async POST_PULL(req) {
      try {
        const actor = await options.verifyActor(req);
        const body = await readJsonPayload<SyncPullRequest>(req, maxPayloadBytes);
        const data = await engine.pull(body, {
          ...baseCallOptions(),
          actorEmail: actor.email,
        });
        return jsonNoStore(data);
      } catch (error) {
        return handleRouteError(error);
      }
    },

    async POST_ANCHOR(req) {
      try {
        const actor = await options.verifyActor(req);
        const body = await readJsonPayload<AdoptAnchorRequest>(req, maxPayloadBytes);
        const data = await engine.adoptAnchor(body, {
          ...baseCallOptions(),
          actorEmail: actor.email,
        });
        return jsonNoStore(data);
      } catch (error) {
        return handleRouteError(error);
      }
    },

    async GET_BACKUPS(req) {
      try {
        await options.verifyActor(req);
        const data = await engine.listBackups(baseCallOptions());
        return jsonNoStore(data);
      } catch (error) {
        return handleRouteError(error);
      }
    },

    async POST_ROLLBACK(req) {
      try {
        const actor = await options.verifyActor(req);
        const body = await readJsonPayload<RollbackRequest>(req, maxPayloadBytes);
        const data = await engine.rollback(body, {
          ...baseCallOptions(),
          actorEmail: actor.email,
        });
        return jsonNoStore(data);
      } catch (error) {
        return handleRouteError(error);
      }
    },

    async GET_LOCKS(req) {
      try {
        await options.verifyActor(req);
        const data = await engine.listLocks(baseCallOptions());
        return jsonNoStore(data);
      } catch (error) {
        return handleRouteError(error);
      }
    },

    async POST_LOCKS(req) {
      try {
        const actor = await options.verifyActor(req);
        const body = await readJsonPayload<AcquireLocksRequest>(req, maxPayloadBytes);
        const data = await engine.acquireLocks(body, {
          ...baseCallOptions(),
          actorEmail: actor.email,
        });
        return jsonNoStore(data);
      } catch (error) {
        return handleRouteError(error);
      }
    },

    async DELETE_LOCKS(req) {
      try {
        const actor = await options.verifyActor(req);
        const body = await readJsonPayload<ReleaseLocksRequest>(req, maxPayloadBytes);
        const data = await engine.releaseLocks(body, {
          ...baseCallOptions(),
          actorEmail: actor.email,
        });
        return jsonNoStore(data);
      } catch (error) {
        return handleRouteError(error);
      }
    },

    async PATCH_LOCKS(req) {
      try {
        const actor = await options.verifyActor(req);
        const body = await readJsonPayload<RenewLocksRequest>(req, maxPayloadBytes);
        const data = await engine.renewLocks(body, {
          ...baseCallOptions(),
          actorEmail: actor.email,
        });
        return jsonNoStore(data);
      } catch (error) {
        return handleRouteError(error);
      }
    },

    async GET_VALIDATE(req) {
      try {
        await options.verifyActor(req);
        const data = await engine.getValidationStatus(baseCallOptions());
        return jsonNoStore(data);
      } catch (error) {
        return handleRouteError(error);
      }
    },

    async POST_VALIDATE(req) {
      try {
        await options.verifyActor(req);
        const body = await readJsonPayload<RunValidationRequest>(req, maxPayloadBytes);
        const data = await engine.startValidations(body, baseCallOptions());
        return jsonNoStore(data, 202);
      } catch (error) {
        return handleRouteError(error);
      }
    },

    async DELETE_VALIDATE(req) {
      try {
        await options.verifyActor(req);
        const data = await engine.cancelValidations(baseCallOptions());
        return jsonNoStore(data);
      } catch (error) {
        return handleRouteError(error);
      }
    },
  };
}
