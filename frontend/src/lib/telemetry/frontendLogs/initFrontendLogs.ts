import { logs } from '@opentelemetry/api';
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http';
import {
	defaultResource,
	resourceFromAttributes,
} from '@opentelemetry/resources';
import {
	BatchLogRecordProcessor,
	LoggerProvider,
} from '@opentelemetry/sdk-logs';
import {
	ATTR_DEPLOYMENT_ENVIRONMENT_NAME,
	ATTR_SERVICE_NAME,
	ATTR_SERVICE_VERSION,
	ATTR_TELEMETRY_SDK_LANGUAGE,
	ATTR_URL_FULL,
	TELEMETRY_SDK_LANGUAGE_VALUE_WEBJS,
} from '@opentelemetry/semantic-conventions';
import { getFrontendLogsConfig } from './config';
import { installConsoleCapture } from './consoleCapture';
import { installGlobalErrorCapture } from './globalErrorCapture';
import { frontendLogger } from './logger';
import type { FrontendLogsConfig } from './types';

/**
 * Batching is tuned for a browser tab: small batches, short delay, and a
 * queue that cannot grow unbounded when the collector is unreachable.
 */
const BATCH_OPTIONS = {
	scheduledDelayMillis: 2000,
	maxQueueSize: 512,
	maxExportBatchSize: 128,
} as const;

let loggerProvider: LoggerProvider | undefined;
let uninstallCaptures: Array<() => void> = [];

const buildResource = (
	config: FrontendLogsConfig,
): ReturnType<typeof defaultResource> => {
	const attributes = {
		[ATTR_SERVICE_NAME]: config.serviceName,
		[ATTR_TELEMETRY_SDK_LANGUAGE]: TELEMETRY_SDK_LANGUAGE_VALUE_WEBJS,
		...(process.env.VERSION
			? { [ATTR_SERVICE_VERSION]: process.env.VERSION }
			: {}),
		...(process.env.ENVIRONMENT
			? {
					[ATTR_DEPLOYMENT_ENVIRONMENT_NAME]: process.env.ENVIRONMENT,
				}
			: {}),
	};

	return defaultResource().merge(resourceFromAttributes(attributes));
};

/**
 * Boots the frontend → OTLP/HTTP → collector → SigNoz log pipeline.
 *
 * No-op unless `VITE_OTEL_LOGS_ENABLED` is `true`, and idempotent so a hot
 * reload or a second call cannot register two providers.
 */
export const initFrontendLogs = (
	config: FrontendLogsConfig = getFrontendLogsConfig(),
): LoggerProvider | undefined => {
	if (!config.enabled || loggerProvider) {
		return loggerProvider;
	}

	const exporter = new OTLPLogExporter({
		url: config.logsUrl,
		headers: config.headers,
	});
	const processor = new BatchLogRecordProcessor({
		exporter,
		...BATCH_OPTIONS,
	});
	const provider = new LoggerProvider({
		resource: buildResource(config),
		processors: [processor],
	});

	logs.setGlobalLoggerProvider(provider);
	loggerProvider = provider;
	uninstallCaptures = [
		installGlobalErrorCapture(),
		installConsoleCapture(config.consoleCapture),
	];

	frontendLogger.info('Frontend log pipeline initialized', {
		[ATTR_URL_FULL]: typeof window === 'undefined' ? '' : window.location.href,
	});

	return provider;
};

/** Sends everything still buffered to the collector. */
export const flushFrontendLogs = async (): Promise<void> => {
	await loggerProvider?.forceFlush();
};

/** Flushes, tears down the provider and restores the patched console methods. */
export const shutdownFrontendLogs = async (): Promise<void> => {
	uninstallCaptures.forEach((uninstall) => uninstall());
	uninstallCaptures = [];

	const provider = loggerProvider;
	loggerProvider = undefined;

	await provider?.shutdown();
};
