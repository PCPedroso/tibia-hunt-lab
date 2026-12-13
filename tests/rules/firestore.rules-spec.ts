/**
 * Testes das Firestore Security Rules rodando no EMULADOR (executam as regras de verdade,
 * inclusive o limite de ~1000 expressoes por requisicao, que os testes estaticos nao detectam).
 *
 * Rodar:  npm run test:rules
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { COMBAT_PAYLOAD, REPORT_PAYLOAD } from './fixtures';

const PROJECT_ID = 'demo-tibia-hunt-lab';

const FREE = { uid: 'free_user', email: 'free.user@example.com' };
const PRO = { uid: 'pro_user', email: 'pro.user@example.com' };
const OTHER = { uid: 'other_user', email: 'other.user@example.com' };
const ADMIN = { uid: 'root_admin_uid', email: 'pclpmarketing@gmail.com' }; // admin raiz

let testEnv: RulesTestEnvironment;

function as(user: { uid: string; email: string }, verified = true) {
  return testEnv
    .authenticatedContext(user.uid, { email: user.email, email_verified: verified })
    .firestore();
}

const NOW_PROFILE = (u: { uid: string; email: string }) => ({
  uid: u.uid,
  displayName: 'Teste',
  email: u.email,
  photoURL: null,
});

// Payload do workspace. TODO: troque pelo JSON real do app (console.log em saveWorkspaceToCloud).
function workspaceBody() {
  return {
    potions: [{ id: 'mana-potion', name: 'Mana Potion' }],
    combatStats: { vocation: 'rp', level: 160, magicLevel: 89 },
    uiPrefs: { theme: 'obsidian-gold', serverPreset: 'global', locale: 'pt-BR', animatedCover: true, sidebarCollapsed: false },
  };
}

function simBody(tool: string, slotIndex: number, payload: unknown) {
  return {
    ownerId: FREE.uid,
    tool,
    slotIndex,
    title: 'Teste',
    characterSlotId: 'slot_1',
    characterName: 'RP Principal',
    summaryMetric: '1.398 DPS · 118,3k/h',
    payload,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8'),
      host: '127.0.0.1',
      port: 8080,
    },
  });
});

afterAll(async () => {
  await testEnv?.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  // Dados base criados com as regras desligadas (perfis, plano pro, admin, grant, audit).
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const u of [FREE, PRO, OTHER]) {
      await setDoc(doc(db, `users/${u.uid}`), { ...NOW_PROFILE(u), createdAt: new Date(), updatedAt: new Date() });
    }
    await setDoc(doc(db, `users/${ADMIN.uid}`), { ...NOW_PROFILE(ADMIN), createdAt: new Date(), updatedAt: new Date() });
    await setDoc(doc(db, `users/${PRO.uid}/subscription/plan`), {
      ownerId: PRO.uid, tier: 'pro', maxCharacters: 5, maxSimsPerTool: 25, updatedAt: new Date(),
    });
    await setDoc(doc(db, `admin_emails/${ADMIN.email}`), {
      email: ADMIN.email, addedBy: ADMIN.email, createdAt: new Date(), updatedAt: new Date(),
    });
    await setDoc(doc(db, `plan_grants/${PRO.email}`), {
      email: PRO.email, tier: 'pro', updatedBy: ADMIN.email, createdAt: new Date(), updatedAt: new Date(),
    });
    await setDoc(doc(db, 'admin_audit_logs/log_1'), {
      actorEmail: ADMIN.email, action: 'set_plan', targetEmail: PRO.email, details: 'teste', createdAt: new Date(),
    });
    await setDoc(doc(db, `users/${FREE.uid}/characters/slot_1`), { ownerId: FREE.uid, name: 'RP Principal' });
  });
});

describe('Workspace (users/{uid}/workspace/state)', () => {
  it('permite criar o workspace do proprio usuario', async () => {
    await assertSucceeds(setDoc(doc(as(FREE), `users/${FREE.uid}/workspace/state`), {
      ownerId: FREE.uid, ...workspaceBody(), activeCharacterSlot: 'slot_1',
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));
  });

  it('permite atualizar (updateDoc) o proprio workspace', async () => {
    const ref = doc(as(FREE), `users/${FREE.uid}/workspace/state`);
    await assertSucceeds(setDoc(ref, {
      ownerId: FREE.uid, ...workspaceBody(), activeCharacterSlot: 'slot_1',
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));
    await assertSucceeds(updateDoc(ref, { ...workspaceBody(), activeCharacterSlot: 'slot_1', updatedAt: serverTimestamp() }));
  });

  it('nega campo extra na raiz do workspace', async () => {
    await assertFails(setDoc(doc(as(FREE), `users/${FREE.uid}/workspace/state`), {
      ownerId: FREE.uid, ...workspaceBody(), hack: true,
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));
  });

  it('nega escrever no workspace de outro usuario', async () => {
    await assertFails(setDoc(doc(as(OTHER), `users/${FREE.uid}/workspace/state`), {
      ownerId: OTHER.uid, ...workspaceBody(), createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));
  });

  it('nega e-mail nao verificado', async () => {
    await assertFails(setDoc(doc(as(FREE, false), `users/${FREE.uid}/workspace/state`), {
      ownerId: FREE.uid, ...workspaceBody(), createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));
  });
});

describe('Simulacoes (payloads reais)', () => {
  it('Combat completo em combat_1 (plano free)', async () => {
    await assertSucceeds(setDoc(doc(as(FREE), `users/${FREE.uid}/simulations/combat_1`),
      simBody('combat', 1, COMBAT_PAYLOAD)));
  });

  it('Combat: cria e depois atualiza o mesmo slot (updateDoc)', async () => {
    const ref = doc(as(FREE), `users/${FREE.uid}/simulations/combat_1`);
    await assertSucceeds(setDoc(ref, simBody('combat', 1, COMBAT_PAYLOAD)));
    await assertSucceeds(updateDoc(ref, {
      title: 'Titulo novo',
      characterSlotId: 'slot_1',
      characterName: 'RP Principal',
      summaryMetric: '1.500 DPS · 120k/h',
      payload: { ...COMBAT_PAYLOAD, dpsAoe: 1500 },
      updatedAt: serverTimestamp(),
    }));
  });

  it('Relatorio com linkedCombatSnapshot em reports_1 (plano free)', async () => {
    await assertSucceeds(setDoc(doc(as(FREE), `users/${FREE.uid}/simulations/reports_1`),
      simBody('reports', 1, REPORT_PAYLOAD)));
  });

  it('Relatorio com campos opcionais null', async () => {
    const payload = { ...REPORT_PAYLOAD, linkedCombatSnapshot: null, linkedCombatTitle: null, linkedCombatChanged: null };
    await assertSucceeds(setDoc(doc(as(FREE), `users/${FREE.uid}/simulations/reports_1`),
      simBody('reports', 1, payload)));
  });

  it('nega slot pago (combat_2) para plano free', async () => {
    await assertFails(setDoc(doc(as(FREE), `users/${FREE.uid}/simulations/combat_2`),
      simBody('combat', 2, COMBAT_PAYLOAD)));
  });

  it('permite slot pago (combat_2) para plano pro', async () => {
    await assertSucceeds(setDoc(doc(as(PRO), `users/${PRO.uid}/simulations/combat_2`),
      { ...simBody('combat', 2, COMBAT_PAYLOAD), ownerId: PRO.uid }));
  });

  it('nega id incompativel com tool/slotIndex', async () => {
    await assertFails(setDoc(doc(as(FREE), `users/${FREE.uid}/simulations/combat_1`),
      simBody('hunt', 1, COMBAT_PAYLOAD)));
  });

  it('nega escrever simulacao de outro usuario', async () => {
    await assertFails(setDoc(doc(as(OTHER), `users/${FREE.uid}/simulations/combat_1`),
      { ...simBody('combat', 1, COMBAT_PAYLOAD), ownerId: OTHER.uid }));
  });

  // TODO: adicionar 'supplies' e 'hunt' com payloads reais (console.log em saveSimulationSlot).
});

describe('Listagens do usuario', () => {
  it('dono lista os proprios personagens com where(ownerId)', async () => {
    await assertSucceeds(getDocs(query(
      collection(as(FREE), `users/${FREE.uid}/characters`), where('ownerId', '==', FREE.uid), limit(20))));
  });

  it('outro usuario nao lista personagens alheios', async () => {
    await assertFails(getDocs(query(
      collection(as(OTHER), `users/${FREE.uid}/characters`), where('ownerId', '==', OTHER.uid), limit(20))));
  });
});

describe('Plano (subscription/plan)', () => {
  const plan = (tier: string, chars: number, sims: number, uid: string) => ({
    ownerId: uid, tier, maxCharacters: chars, maxSimsPerTool: sims, updatedAt: serverTimestamp(),
  });

  it('usuario free NAO consegue se promover para elite', async () => {
    await assertFails(setDoc(doc(as(FREE), `users/${FREE.uid}/subscription/plan`), plan('elite', 15, 100, FREE.uid)));
  });

  it('usuario free pode gravar o proprio plano free', async () => {
    await assertSucceeds(setDoc(doc(as(FREE), `users/${FREE.uid}/subscription/plan`), plan('free', 1, 1, FREE.uid)));
  });

  it('usuario com grant pro pode sincronizar plano pro', async () => {
    await assertSucceeds(setDoc(doc(as(PRO), `users/${PRO.uid}/subscription/plan`), plan('pro', 5, 25, PRO.uid)));
  });
});

describe('Admin (consultas SEM where, como no painel)', () => {
  it('admin raiz lista admin_emails', async () => {
    await assertSucceeds(getDocs(query(collection(as(ADMIN), 'admin_emails'), limit(100))));
  });

  it('admin raiz lista users', async () => {
    await assertSucceeds(getDocs(query(collection(as(ADMIN), 'users'), limit(100))));
  });

  it('admin raiz lista plan_grants', async () => {
    await assertSucceeds(getDocs(query(collection(as(ADMIN), 'plan_grants'), limit(200))));
  });

  it('admin raiz lista audit logs ordenados', async () => {
    await assertSucceeds(getDocs(query(
      collection(as(ADMIN), 'admin_audit_logs'), orderBy('createdAt', 'desc'), limit(50))));
  });

  it('admin raiz lista characters e simulations de um usuario', async () => {
    await assertSucceeds(getDocs(query(collection(as(ADMIN), `users/${FREE.uid}/characters`), limit(20))));
    await assertSucceeds(getDocs(query(collection(as(ADMIN), `users/${FREE.uid}/simulations`), limit(120))));
  });

  it('admin le o plano de outro usuario', async () => {
    await assertSucceeds(getDoc(doc(as(ADMIN), `users/${PRO.uid}/subscription/plan`)));
  });

  it('usuario comum NAO lista admin_emails, users, plan_grants nem audit logs', async () => {
    await assertFails(getDocs(query(collection(as(FREE), 'admin_emails'), limit(100))));
    await assertFails(getDocs(query(collection(as(FREE), 'users'), limit(100))));
    await assertFails(getDocs(query(collection(as(FREE), 'plan_grants'), limit(200))));
    await assertFails(getDocs(query(collection(as(FREE), 'admin_audit_logs'), limit(50))));
  });

  it('admin com e-mail NAO verificado perde o acesso', async () => {
    await assertFails(getDocs(query(collection(as(ADMIN, false), 'admin_emails'), limit(100))));
  });

  it('usuario comum NAO consegue se adicionar como admin', async () => {
    await assertFails(setDoc(doc(as(FREE), `admin_emails/${FREE.email}`), {
      email: FREE.email, addedBy: FREE.email, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));
  });
});
