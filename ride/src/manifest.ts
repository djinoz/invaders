import type { PluginManifest } from '@fairground/runtime';

export const manifest: PluginManifest = {
  id: 'invaders',
  version: '1.0.0',
  apiVersion: '1',
  title: 'Invaders',
  shortDescription: 'A retro arcade shooter. Hold back the advancing hordes from behind your bunkers.',
  category: 'fun',
  icon: '👾',
  accent: '#3fbf3f',
  maturity: 'pilot',
  entry: 'native',
  capabilities: {
    persistence: 'cloud',
    authentication: 'optional',
    sharing: 'none',
    leaderboard: 'opt-in-public',
    network: 'trusted-write',
    notifications: false,
    export: false,
  },
  progress: {
    schemaVersion: 1,
    unit: 'custom',
    completionModel: 'milestones',
    streakEnabledByDefault: false,
    supportsResume: true,
    supportsReset: true,
  },
  stateSchemaVersion: 1,
  privacy: { sensitivity: 'low', cloudSyncDefault: 'on' },
  backend: {
    storage: 'trusted-collections',
    callables: [
      { name: 'getLeaderboard', auth: 'optional' },
      { name: 'submitScore', auth: 'email', rateLimit: 'score-submit' },
    ],
    collections: [{ name: 'invadersLeaderboard', access: 'trusted-function-only' }],
    secrets: [],
  },
};
