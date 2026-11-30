import { logs, SeverityNumber, type Logger } from '@opentelemetry/api';
import { serializeAttributes } from './serialize';
import type {
	FrontendLogAttributes,
	FrontendLogger,
	FrontendLogLevel,
} from './types';

/** Instrumentation scope reported to SigNoz. */
const LOGGER_NAME = 'signoz-frontend';

const SEVERITY_BY_LEVEL: Record<
	FrontendLogLevel,
	{ number: SeverityNumber; text: string }
> = {
	debug: { number: SeverityNumber.DEBUG, text: 'DEBUG' },
	info: { number: SeverityNumber.INFO, text: 'INFO' },
	warn: { number: SeverityNumber.WARN, text: 'WARN' },
	error: { number: SeverityNumber.ERROR, text: 'ERROR' },
	fatal: { number: SeverityNumber.FATAL, text: 'FATAL' },
};

let cachedLogger: Logger | undefined;

/**
 * Resolves the logger lazily: before `initFrontendLogs` registers a provider
 * the API hands back a no-op logger, and a proxy logger after that.
 */
const getLogger = (): Logger => {
	cachedLogger ??= logs.getLogger(LOGGER_NAME, process.env.VERSION);

	return cachedLogger;
};

/**
 * Emits a single log record.
 *
 * Emission is best-effort and never throws: telemetry must not be able to
 * break a user-facing code path or an error handler that calls the logger.
 */
export const emitLog = (
	level: FrontendLogLevel,
	message: string,
	attributes?: FrontendLogAttributes,
): void => {
	try {
		const severity = SEVERITY_BY_LEVEL[level];

		getLogger().emit({
			severityNumber: severity.number,
			severityText: severity.text,
			body: message,
			attributes: serializeAttributes(attributes),
		});
	} catch {
		// Swallow: a failed log emission is not worth surfacing to the caller.
	}
};

/**
 * App-wide logger.
 *
 * Safe to call before (or without) `initFrontendLogs`: records are dropped by
 * the no-op provider when frontend log shipping is disabled.
 */
export const frontendLogger: FrontendLogger = {
	debug: (message, attributes) => emitLog('debug', message, attributes),
	info: (message, attributes) => emitLog('info', message, attributes),
	warn: (message, attributes) => emitLog('warn', message, attributes),
	error: (message, attributes) => emitLog('error', message, attributes),
	fatal: (message, attributes) => emitLog('fatal', message, attributes),
};
