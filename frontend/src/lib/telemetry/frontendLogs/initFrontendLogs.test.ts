jest.mock('@opentelemetry/api', () => {
	const actual = jest.requireActual('@opentelemetry/api');

	return {
		...actual,
		logs: {
			getLogger: jest.fn(() => ({ emit: jest.fn() })),
			setGlobalLoggerProvider: jest.fn(),
		},
	};
});

jest.mock('@opentelemetry/exporter-logs-otlp-http', () => ({
	OTLPLogExporter: jest.fn().mockImplementation(() => ({
		export: jest.fn().mockResolvedValue({ code: 0 }),
		forceFlush: jest.fn().mockResolvedValue(undefined),
		shutdown: jest.fn().mockResolvedValue(undefined),
	})),
}));

jest.mock('@opentelemetry/sdk-logs', () => {
	class LoggerProvider {
		config: unknown;

		forceFlush = jest.fn().mockResolvedValue(undefined);

		shutdown = jest.fn().mockResolvedValue(undefined);

		constructor(config: unknown) {
			this.config = config;
		}
	}

	return {
		LoggerProvider,
		BatchLogRecordProcessor: jest.fn(),
	};
});

jest.mock('@opentelemetry/resources', () => ({
	defaultResource: jest.fn(() => ({
		merge: jest.fn((other: unknown) => other),
	})),
	resourceFromAttributes: jest.fn((attributes: unknown) => ({ attributes })),
}));

jest.mock('./consoleCapture', () => ({
	installConsoleCapture: jest.fn(() => jest.fn()),
}));

jest.mock('./globalErrorCapture', () => ({
	installGlobalErrorCapture: jest.fn(() => jest.fn()),
}));

import { logs } from '@opentelemetry/api';
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { BatchLogRecordProcessor } from '@opentelemetry/sdk-logs';
import { installConsoleCapture } from './consoleCapture';
import { installGlobalErrorCapture } from './globalErrorCapture';
import {
	flushFrontendLogs,
	initFrontendLogs,
	shutdownFrontendLogs,
} from './initFrontendLogs';
import type { FrontendLogsConfig } from './types';

const baseConfig: FrontendLogsConfig = {
	enabled: true,
	endpoint: 'http://collector:4318',
	logsUrl: 'http://collector:4318/v1/logs',
	headers: { 'signoz-ingestion-key': 'secret' },
	serviceName: 'signoz-ui',
	consoleCapture: 'warn',
};

const exporterCtor = OTLPLogExporter as unknown as jest.Mock;
const processorCtor = BatchLogRecordProcessor as unknown as jest.Mock;
const installConsole = installConsoleCapture as unknown as jest.Mock;
const installErrors = installGlobalErrorCapture as unknown as jest.Mock;
const mockedLogs = logs as unknown as {
	setGlobalLoggerProvider: jest.Mock;
};

afterEach(async () => {
	await shutdownFrontendLogs();
});

describe('initFrontendLogs', () => {
	it('does nothing when frontend logs are disabled', () => {
		expect(initFrontendLogs({ ...baseConfig, enabled: false })).toBeUndefined();

		expect(exporterCtor).not.toHaveBeenCalled();
		expect(mockedLogs.setGlobalLoggerProvider).not.toHaveBeenCalled();
		expect(installConsole).not.toHaveBeenCalled();
		expect(installErrors).not.toHaveBeenCalled();
	});

	it('wires the OTLP exporter, batching and resource', () => {
		initFrontendLogs(baseConfig);

		expect(exporterCtor).toHaveBeenCalledWith({
			url: 'http://collector:4318/v1/logs',
			headers: { 'signoz-ingestion-key': 'secret' },
		});
		expect(processorCtor).toHaveBeenCalledWith(
			expect.objectContaining({
				maxQueueSize: 512,
				scheduledDelayMillis: 2000,
				maxExportBatchSize: 128,
			}),
		);
		expect(resourceFromAttributes).toHaveBeenCalledWith(
			expect.objectContaining({
				'service.name': 'signoz-ui',
				'telemetry.sdk.language': 'webjs',
			}),
		);
	});

	it('registers the global provider and installs both capture hooks', () => {
		const provider = initFrontendLogs(baseConfig);

		expect(provider).toBeDefined();
		expect(mockedLogs.setGlobalLoggerProvider).toHaveBeenCalledWith(provider);
		expect(installConsole).toHaveBeenCalledWith('warn');
		expect(installErrors).toHaveBeenCalledTimes(1);
	});

	it('is idempotent', () => {
		const provider = initFrontendLogs(baseConfig);

		expect(initFrontendLogs(baseConfig)).toBe(provider);
		expect(exporterCtor).toHaveBeenCalledTimes(1);
	});

	it('flushes and shuts the provider down', async () => {
		const provider = initFrontendLogs(baseConfig) as unknown as {
			forceFlush: jest.Mock;
			shutdown: jest.Mock;
		};

		await flushFrontendLogs();
		await shutdownFrontendLogs();

		expect(provider.forceFlush).toHaveBeenCalledTimes(1);
		expect(provider.shutdown).toHaveBeenCalledTimes(1);
	});

	it('restores the capture hooks on shutdown', async () => {
		const uninstallConsole = jest.fn();
		const uninstallErrors = jest.fn();
		installConsole.mockReturnValueOnce(uninstallConsole);
		installErrors.mockReturnValueOnce(uninstallErrors);

		initFrontendLogs(baseConfig);
		await shutdownFrontendLogs();

		expect(uninstallConsole).toHaveBeenCalledTimes(1);
		expect(uninstallErrors).toHaveBeenCalledTimes(1);
	});
});
