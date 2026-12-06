import { Client, Connection } from '@temporalio/client';
import { TASK_QUEUE, type RadarInput } from './shared.js';
import { DEFAULT_INPUT } from './input.js';

const connection = await Connection.connect({ address: process.env.TEMPORAL_ADDRESS ?? 'localhost:7233' });
const client = new Client({ connection });

const input: RadarInput = DEFAULT_INPUT;
const workflowId = `radar-${Date.now()}`;
const started = Date.now();
const handle = await client.workflow.start('outlierRadar', { taskQueue: TASK_QUEUE, workflowId, args: [input] });
console.log(`Started ${workflowId}: http://localhost:8233/namespaces/default/workflows/${workflowId}/${handle.firstExecutionRunId}/history`);
const report = await handle.result();
console.log(`Report: ${report} (${((Date.now() - started) / 1000).toFixed(1)}s)`);
await connection.close();
