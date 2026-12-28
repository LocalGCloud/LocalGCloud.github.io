import indexed from './emulator-comparisons/index.json';

const metrics = indexed as Record<string, { total: number; exclusive: number; hasCompetitor: boolean }>;

// Visitor-facing rows written by scripts/sync-emulator-comparisons.py. `other` is absent for services
// whose comparison document has no competitor column (then `hasCompetitor` is false and the competitor
// details below stay unused); `default` only where a second profile exists. `description` says what the production
// feature is and `docs` is Google's own documentation page for it; both are always present. `area` is the category the
// page groups features under. `notes` states how the result differs and is often empty.
export interface ComparisonRow {
  id: string; name: string; area: string; local: string; other?: string; default?: string; description: string; docs: string; notes: string;
}
interface ComparisonDefinition {
  id: string; slug: string; name: string; engine: string; competitor?: string; baseline: string; baselineUrl: string;
  summary: string; scope: string;
}

const inventories = import.meta.glob('./emulator-comparisons/*.json', { eager: true, import: 'default' });
const assets = import.meta.glob('./emulator-comparisons/*.json', { eager: true, query: '?url', import: 'default' });

const definitions: ComparisonDefinition[] = [
  {
    id: 'gcs', slug: 'cloud-storage', name: 'Cloud Storage', engine: 'LocalCloud GCS',
    competitor: 'fake-gcs-server', baseline: 'fake-gcs-server',
    baselineUrl: 'https://github.com/fsouza/fake-gcs-server/tree/3c29d20789f6475f65d2554ad6898c4afd7124bb',
    summary: 'Covers permissions, HMAC credentials, object moves, XML multipart uploads and notification recovery.',
    scope: 'Permission checks use an opt-in local evaluator or an external authorization callback. HMAC verification covers supported XML routes; moves stay within one bucket.',
  },
  {
    id: 'firestore', slug: 'firestore', name: 'Firestore', engine: 'LocalCloud Firestore',
    competitor: 'Google Firestore emulator', baseline: 'Google Firestore emulator · Java 1.22.0',
    baselineUrl: 'https://docs.cloud.google.com/firestore/native/docs/emulator',
    summary: 'Covers missing-index failures, query Explain and optimistic transaction conflicts.',
    scope: 'Counts describe current production behavior. Persistence and Admin APIs require a configured engine.',
  },
  {
    id: 'bigtable', slug: 'bigtable', name: 'Bigtable', engine: 'LocalCloud Bigtable',
    competitor: 'Google Cloud Bigtable emulator', baseline: 'Google Cloud Bigtable emulator · client library v1.58.0',
    baselineUrl: 'https://docs.cloud.google.com/bigtable/docs/emulator',
    summary: 'Covers persistent data, backups, restricted views, change streams and SQL.',
    scope: 'Change streams support local partition split/merge simulation. IAM permission enforcement is opt-in with --iam-enforce. Google emulator results use its open-source implementation.',
  },
  {
    id: 'spanner', slug: 'spanner', name: 'Spanner', engine: 'LocalCloud Spanner',
    competitor: 'Google Spanner emulator', baseline: 'Google Spanner emulator v1.5.59',
    baselineUrl: 'https://github.com/GoogleCloudPlatform/cloud-spanner-emulator/tree/d357ec1d2b08ae92ce1da4c5078de82fda0c07ab',
    summary: 'Covers persisted databases, backup recovery, database roles and graph algorithms.',
    scope: 'This comparison uses v1.5.59. Persistence and backups require --data_dir. Database roles enforce privileges; IAM policies do not.',
  },
  {
    id: 'bigquery', slug: 'bigquery', name: 'BigQuery', engine: 'LocalCloud BigQuery',
    competitor: 'goccy BigQuery emulator', baseline: 'goccy BigQuery emulator',
    baselineUrl: 'https://github.com/goccy/bigquery-emulator/tree/cb8555bee739c794343337e8c3242b59d5d7470a',
    summary: 'Covers ML, Apache Iceberg managed tables, external tables, federation, policies, snapshots and clones alongside SQL.',
    scope: 'Full edition counts. ML.DISTANCE also works in Lite. Generative ML needs a provider. Unassessed competitor results provisionally count as unavailable.',
  },
];

export const emulatorComparisons = definitions.map(definition => {
  const key = `./emulator-comparisons/${definition.id}.json`;
  const rows = inventories[key] as ComparisonRow[];
  return { ...definition, ...metrics[definition.id], rows, dataUrl: assets[key] as string,
    path: `/compare/emulators/${definition.slug}/`,
    workspacePath: `/compare/emulators/?service=${definition.slug}`,
    provisional: rows.some(row => ['available', 'limited'].includes(row.local) && row.other === 'unknown'),
    areas: [...new Set(rows.map(row => row.area))],
  };
});
