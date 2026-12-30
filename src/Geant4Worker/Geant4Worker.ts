/**
 * Geant4 Worker wrapper for UI
 *
 * Additional credits:
 * - https://github.com/ostatni5
 * - https://github.com/lkwinta
 */

import { captureError, measure, startTimer, Timer } from '../observability';
import { JobUnknownStatus, StatusState } from '../types/ResponseTypes';
import {
	Geant4WorkerMessage,
	Geant4WorkerMessageDatasetProgress,
	Geant4WorkerMessageFile,
	Geant4WorkerMessageType,
	Geant4WorkerPromise
} from './Geant4WorkerTypes';

export default class Geant4Worker {
	private static readonly DATASET_PROGRESS_TIMEOUT_MS = 3000;

	private worker: Worker | undefined;
	private state: JobUnknownStatus['jobState'] = StatusState.PENDING;
	private isInitialized = false;
	private depsLoaded = false;
	private startTime: number = Date.now();
	private endTime: number | null = null;
	private simulatedPrimaries: number = 0;
	private simulationTimer: Timer | undefined;

	// To make possible to await calls to this class until
	// worker returns the message, we add a unique index to each worker call,
	// return a promise, storing its resolve() function in resolvers under call id.
	// When there is a status update with known id, we call the associated resolve()
	private idx: number = 1;
	private resolvers: {
		[k: number]: { resolve: (value: any) => void; reject: (reason?: any) => void };
	} = {};

	private makePromise<T>(message: Geant4WorkerMessage, timeoutMs?: number) {
		const idx = this.idx++;

		this.workerPostPromise({
			idx,
			message
		});

		return new Promise<T>((resolve, reject) => {
			if (timeoutMs === undefined) {
				this.resolvers[idx] = { resolve, reject };

				return;
			}

			const timer = setTimeout(() => {
				if (!this.resolvers.hasOwnProperty(idx)) {
					return;
				}

				delete this.resolvers[idx];
				reject(new Error(`Geant4 worker did not answer within ${timeoutMs}ms`));
			}, timeoutMs);

			this.resolvers[idx] = {
				resolve: value => {
					clearTimeout(timer);
					resolve(value);
				},
				reject: reason => {
					clearTimeout(timer);
					reject(reason);
				}
			};
		});
	}

	private resolvePromiseIfExists(promise: Geant4WorkerPromise) {
		if (!promise.idx) {
			return;
		}

		if (!this.resolvers.hasOwnProperty(promise.idx)) {
			return;
		}

		this.resolvers[promise.idx].resolve(promise.message.data);
		delete this.resolvers[promise.idx];
	}

	private rejectPromiseIfExists(promise: Geant4WorkerPromise) {
		if (!promise.idx) {
			return;
		}

		if (!this.resolvers.hasOwnProperty(promise.idx)) {
			return;
		}

		this.resolvers[promise.idx].reject(promise.message.data);
		delete this.resolvers[promise.idx];
	}

	// Helper function for the sake of type safety
	private workerPostMessage(msg: Geant4WorkerMessage) {
		this.workerPostPromise({
			idx: undefined,
			message: msg
		});
	}

	private workerPostPromise(promise: Geant4WorkerPromise) {
		this.worker?.postMessage(promise);
	}

	getState() {
		return this.state;
	}

	getStartTime() {
		return new Date(this.startTime).toISOString();
	}

	getEndTime() {
		return this.endTime ? new Date(this.endTime).toISOString() : null;
	}

	getSimulatedPrimaries() {
		return this.simulatedPrimaries;
	}

	getIsInitialized() {
		return this.isInitialized;
	}

	init() {
		if (this.worker) {
			throw new Error('init() already called on this object');
		}

		this.worker = new Worker(new URL('./geant4Worker.worker.ts', import.meta.url));

		this.worker.onmessage = (event: MessageEvent<Geant4WorkerPromise>) => {
			const { message } = event.data;

			switch (message.type) {
				case Geant4WorkerMessageType.PRINT:
					console.log('From worker: ', message.data);

					break;
				case Geant4WorkerMessageType.PRINT_ERROR:
					console.error('From worker: ', message.data);

					break;
				case Geant4WorkerMessageType.PROGRESS:
					this.simulatedPrimaries = message.data as number;

					break;
				case Geant4WorkerMessageType.ERROR:
					if (message.data) {
						const error = message.data as Error;

						console.error('Error:', error.message);
						console.error('Error details:', error);
					}

					captureError(message.data ?? new Error('Geant4 worker reported an error'), {
						area: 'geant4',
						attributes: {
							stage: this.state === StatusState.RUNNING ? 'simulation' : 'setup'
						},
						projectData: true
					});
					this.simulationTimer?.end('error', { primaries: this.simulatedPrimaries });

					this.endTime = Date.now();
					this.state = StatusState.FAILED;

					this.rejectPromiseIfExists(event.data);
					this.destroy();

					return;
			}

			this.resolvePromiseIfExists(event.data);
		};

		// e.g. the worker script failed to load; such errors never reach onmessage
		this.worker.onerror = event => {
			// reported here, so it does not reach the window's handler as a second error
			event.preventDefault();

			const error = new Error(event.message || 'Geant4 worker failed');
			captureError(error, {
				area: 'geant4',
				attributes: { stage: this.isInitialized ? 'worker' : 'worker_start' }
			});

			// a worker that failed to start will not answer, so nothing waits for it forever;
			// after start an uncaught error does not stop the worker, which may still finish
			if (!this.isInitialized) {
				this.state = StatusState.FAILED;
				this.endTime = Date.now();
				Object.values(this.resolvers).forEach(({ reject }) => reject(error));
				this.resolvers = {};
			}
		};

		return measure('geant4.wasm_init', () =>
			this.makePromise<void>({ type: Geant4WorkerMessageType.INIT_WASM_MODULE })
		).then(() => {
			this.isInitialized = true;
		});
	}

	cancel() {
		this.simulationTimer?.end('cancelled', { primaries: this.simulatedPrimaries });
		this.markSafeForTermination();
		this.state = StatusState.CANCELED;
	}

	markSafeForTermination() {
		// we can delay the call should it be needed in the future
		this.destroy();
	}

	private destroy() {
		this.worker?.terminate();
		this.worker = undefined;
		this.isInitialized = false;
		this.depsLoaded = false;

		// A terminated worker will never answer, so every outstanding request
		// must be rejected. Otherwise a status refresh awaiting
		// pollDatasetProgress() would hang forever and freeze all local
		// simulation cards, since getPageStatus waits for all of them together.
		const error = new Error('Geant4 worker was terminated before responding');

		Object.values(this.resolvers).forEach(({ reject }) => reject(error));
		this.resolvers = {};
	}

	async loadDeps() {
		if (!this.worker || !this.isInitialized) {
			throw new Error('Worker is not initialized. Call init() first.');
		}

		if (this.depsLoaded) {
			console.error('Deps already loaded');
		}

		return measure(
			'geant4.datasets_load',
			() => this.makePromise<void>({ type: Geant4WorkerMessageType.INIT_DATA_FILES }),
			{ mode: 'full' }
		).then(() => {
			this.depsLoaded = true;
		});
	}

	async loadDepsLazy() {
		if (!this.worker || !this.isInitialized) {
			throw new Error('Worker is not initialized. Call init() first.');
		}

		if (this.depsLoaded) {
			console.error('Deps already loaded');
		}

		return measure(
			'geant4.datasets_load',
			() => this.makePromise<void>({ type: Geant4WorkerMessageType.INIT_LAZY_FILES }),
			{ mode: 'lazy' }
		).then(() => {
			this.depsLoaded = true;
		});
	}

	async includeFile(name: string, data: string) {
		if (!this.worker || !this.isInitialized) {
			throw new Error('Worker is not initialized. Call init() first.');
		}

		return await this.makePromise({
			type: Geant4WorkerMessageType.CREATE_FILE,
			data: { name, data }
		});
	}

	async start() {
		if (!this.worker || !this.isInitialized) {
			throw new Error('Worker is not initialized. Call init() first.');
		}

		// Worker will acknowledge the message and wait for the deps to load
		// no need for additional logic here
		this.state = StatusState.RUNNING;
		this.startTime = Date.now();

		this.simulationTimer = startTimer('geant4.simulation');

		this.makePromise<number>({ type: Geant4WorkerMessageType.SIMULATION })
			.then(result => {
				this.state = StatusState.COMPLETED;
				this.endTime = Date.now();
				this.simulationTimer?.end('ok', { primaries: this.simulatedPrimaries });
				console.log('Simulation completed', result);
			})
			// the error was already reported when the worker sent it
			.catch(() => this.simulationTimer?.end('error'));
	}

	async fetchResultsFile(name: string) {
		if (!this.worker || this.state !== StatusState.COMPLETED) {
			throw new Error(
				'Worker state is invalid. Results can only be fetched after simulation is completed.'
			);
		}

		const result = await this.makePromise<Geant4WorkerMessageFile>({
			type: Geant4WorkerMessageType.READ_FILE,
			data: name
		}).then(result => {
			console.log(result);

			return result.data;
		});

		return result;
	}

	async pollDatasetProgress() {
		if (!this.worker || !this.isInitialized) {
			throw new Error('Worker is not initialized. Call init() first.');
		}

		return await this.makePromise<Geant4WorkerMessageDatasetProgress>(
			{ type: Geant4WorkerMessageType.POLL_DATASET_PROGRESS },
			Geant4Worker.DATASET_PROGRESS_TIMEOUT_MS
		);
	}
}
